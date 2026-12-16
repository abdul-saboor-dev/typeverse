import { describe, expect, it } from 'vitest';
import { generateBloomScene } from './scene';
import { hashString, mulberry32 } from './rng';
import { decodeSharedState, encodeSharedState } from './urlState';

describe('deterministic generation', () => {
  it('produces the same RNG sequence for the same seed', () => {
    const a = mulberry32(hashString('bloom'));
    const b = mulberry32(hashString('bloom'));
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('produces the same Bloom scene for the same text and seed', () => {
    expect(generateBloomScene('bloom', 42)).toEqual(generateBloomScene('bloom', 42));
  });

  it('changes composition when the seed changes', () => {
    const first = generateBloomScene('bloom', 42);
    const second = generateBloomScene('bloom', 43);
    expect(second.entities.map((entity) => [entity.x, entity.y])).not.toEqual(
      first.entities.map((entity) => [entity.x, entity.y]),
    );
  });

  it('does not connect vines across spaces', () => {
    const scene = generateBloomScene('two words', 7);
    const space = scene.anchors.find((anchor) => anchor.char === ' ');
    expect(space).toBeTruthy();
    expect(scene.vines.some((vine) => vine.fromIndex === space!.index || vine.toIndex === space!.index)).toBe(false);
  });

  it('caps entity count for long phrases', () => {
    const scene = generateBloomScene('a very long phrase that keeps growing and growing', 9);
    expect(scene.entities.length).toBeLessThanOrEqual(260);
    expect(scene.fontSize).toBeGreaterThanOrEqual(58);
  });
});

describe('shared URL state', () => {
  it('round-trips text, background and seed', () => {
    const url = encodeSharedState(
      { text: 'Hello Bloom', background: 'paper', seed: 123456 },
      'https://example.com/typeverse?old=1#fragment',
    );
    expect(decodeSharedState(new URL(url).search)).toEqual({
      text: 'Hello Bloom',
      background: 'paper',
      seed: 123456,
    });
  });

  it('ignores invalid background values', () => {
    expect(decodeSharedState('?bg=unknown&seed=nope')).toEqual({});
  });
});
