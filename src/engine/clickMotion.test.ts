import { describe, expect, it } from 'vitest';
import { isVisitorWord } from './clickMotion';
import {
  butterflyVisitorActive, duoPoses, initialButterflyDuo,
  stepButterflyDuo, summonButterflyVisitor,
} from './life';

describe('click motion', () => {
  it('visitor words still call the visitor', () => {
    expect(isVisitorWord('spaceship')).toBe(true);
    expect(isVisitorWord('butterfly!')).toBe(true);
    expect(isVisitorWord('hello')).toBe(false);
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
      duo = stepButterflyDuo(duo, perches, bounds, 0.05, i * 0.05, () => 0.5);
    }
    expect(duo.phase).toBe('play');
    expect(duoPoses(duo)).toHaveLength(2);
  });

  it('the authored lifecycle still brings the second butterfly to play', () => {
    const perches = [{ x: 0, y: -120 }, { x: 180, y: -90 }];
    const bounds = { minX: -600, maxX: 600, minY: -500, maxY: 300 };
    let duo = initialButterflyDuo(perches, bounds, 7);
    let visited = false;
    for (let i = 0; i < 1800 && !visited; i += 1) {
      duo = stepButterflyDuo(duo, perches, bounds, 0.05, i * 0.05, () => 0.1);
      visited = duo.phase === 'visitor-enter' || duo.phase === 'play';
    }
    expect(visited).toBe(true);
  });
});
