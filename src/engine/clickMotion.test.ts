import { describe, expect, it } from 'vitest';
import {
  clickBurstLimit, clickDropCount, nearestBloomTap, nearestCosmicTap,
  visitorSummonReady,
} from './clickMotion';
import { generateCosmicScene } from './cosmic';
import {
  butterflyVisitorActive, duoPoses, initialButterflyDuo,
  stepButterflyDuo, summonButterflyVisitor,
} from './life';
import { generateBloomScene } from './scene';

describe('click motion', () => {
  it('finds the nearest live rose and ignores pruned plants', () => {
    const scene = generateBloomScene('bloom', 42);
    const plant = scene.plants.find((item) => item.flower)!;
    const point = {
      x: plant.base.x + plant.flower!.x + 8,
      y: plant.base.y + plant.flower!.y - 6,
    };
    expect(nearestBloomTap(scene, new Set(), point)?.plantId).toBe(plant.id);
    expect(nearestBloomTap(scene, new Set([plant.id]), point)?.plantId)
      .not.toBe(plant.id);
    expect(nearestBloomTap(scene, new Set(), { x: 99999, y: 99999 })).toBeNull();
  });

  it('finds the nearest cosmic body with its orbit geometry', () => {
    const scene = generateCosmicScene('cosmic', 42);
    const system = scene.systems[2];
    const target = nearestCosmicTap(scene, {
      x: system.body.x + 5,
      y: system.body.y - 4,
    });
    expect(target?.systemId).toBe(system.id);
    expect(target?.orbitRx).toBe(system.orbitRx);
    expect(nearestCosmicTap(scene, { x: -99999, y: -99999 })).toBeNull();
  });

  it('throttles tap-summoned visitors by visitor call pace', () => {
    expect(visitorSummonReady(0, 1000, 0, false)).toBe(false);
    expect(visitorSummonReady(0, 1000, 100, true)).toBe(false);
    expect(visitorSummonReady(1000, 5000, 100, false)).toBe(false);
    expect(visitorSummonReady(1000, 10000, 100, false)).toBe(true);
    expect(visitorSummonReady(1000, 5600, 200, false)).toBe(true);
    expect(visitorSummonReady(1000, 10000, 50, false)).toBe(false);
  });

  it('caps bursts and drops on low-end quality', () => {
    expect(clickBurstLimit('low')).toBeLessThan(clickBurstLimit('high'));
    expect(clickDropCount('low')).toBeLessThan(clickDropCount('balanced'));
    expect(clickDropCount('balanced')).toBeLessThan(clickDropCount('high'));
  });

  it('summons the butterfly visitor in from an edge to play', () => {
    const perches = [{ x: 0, y: -120 }, { x: 180, y: -90 }];
    const bounds = { minX: -600, maxX: 600, minY: -500, maxY: 300 };
    const summoned = summonButterflyVisitor(
      initialButterflyDuo(perches, bounds, 7), perches, bounds, () => 0.5,
    );
    expect(summoned.phase).toBe('visitor-enter');
    expect(butterflyVisitorActive(summoned)).toBe(true);
    expect(summoned.visitor.pose.visible).toBe(true);
    expect(Math.abs(summoned.visitor.pose.x)).toBeGreaterThan(600);
    let duo = summoned;
    for (let i = 0; i < 240 && duo.phase !== 'play'; i += 1) {
      duo = stepButterflyDuo(duo, perches, bounds, 0.05, i * 0.05, () => 0.5, 100, 100);
    }
    expect(duo.phase).toBe('play');
    expect(duoPoses(duo)).toHaveLength(2);
  });

  it('visitor call zero keeps the second butterfly away', () => {
    const perches = [{ x: 0, y: -120 }, { x: 180, y: -90 }];
    const bounds = { minX: -600, maxX: 600, minY: -500, maxY: 300 };
    let duo = initialButterflyDuo(perches, bounds, 7);
    for (let i = 0; i < 900; i += 1) {
      duo = stepButterflyDuo(duo, perches, bounds, 0.05, i * 0.05, () => 0.1, 100, 0);
      expect(duo.phase).not.toBe('visitor-enter');
      expect(duo.phase).not.toBe('play');
    }
  });
});
