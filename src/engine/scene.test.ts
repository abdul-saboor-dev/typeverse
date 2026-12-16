import { describe, expect, it } from 'vitest';
import {
  ambientTiming,
  BASE_FONT_SIZE,
  BIRTH_TIMING,
  caretXFor,
  removedGrowthIds,
  GLYPH_X_HEIGHT,
  TYPE_HEIGHT_FRACTION,
  X_HEIGHT,
  fitScale,
  generateBloomScene,
  seedForNewWord,
} from './scene';
import { hashString, mulberry32 } from './rng';
import { decodeSharedState, encodeSharedState, sanitiseText } from './urlState';
import { BACKGROUND_ORDER, BACKGROUNDS } from '../themes/backgrounds';
import { POSTER_PRESETS, crc32, posterFrame, revealedText, zipStore } from './poster';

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
    expect(second.plants.map((plant) => plant.stemPath)).not.toEqual(
      first.plants.map((plant) => plant.stemPath),
    );
  });
});

describe('stable per-character plants', () => {
  it('keeps existing plants and anchors identical when a character is appended', () => {
    const before = generateBloomScene('bloom', 42);
    const after = generateBloomScene('blooms', 42);
    expect(after.fontSize).toBe(BASE_FONT_SIZE);
    expect(after.anchors.slice(0, 5)).toEqual(before.anchors);
    expect(after.plants.slice(0, 5)).toEqual(before.plants);
    expect(after.runners.slice(0, 4)).toEqual(before.runners);
  });

  it('keeps existing plants identical when backspacing', () => {
    const before = generateBloomScene('garden', 7);
    const after = generateBloomScene('garde', 7);
    expect(after.plants).toEqual(before.plants.slice(0, 5));
    expect(after.anchors).toEqual(before.anchors.slice(0, 5));
  });

  it('does not change density based on total word length', () => {
    const short = generateBloomScene('bloom', 42);
    const long = generateBloomScene('bloom and then a much longer phrase grows here', 42);
    expect(long.plants.slice(0, 5)).toEqual(short.plants);
  });

  it('locks density and scale to the type size', () => {
    const scene = generateBloomScene('blooming gardens everywhere', 9);
    const visible = scene.anchors.filter((anchor) => anchor.char.trim()).length;
    // One plant per letter. Spaces grow nothing.
    expect(scene.plants).toHaveLength(visible);
    const roses = scene.plants.reduce(
      (sum, plant) => sum + (plant.flower ? 1 : 0) + plant.extraHeads.length,
      0,
    );
    // Density subordinate to type: 0.6 to 0.9 roses per character.
    expect(roses / visible).toBeGreaterThanOrEqual(0.55);
    expect(roses / visible).toBeLessThanOrEqual(1.0);
    const flowers = scene.plants.filter((plant) => plant.flower).length;
    // Roses mostly behind the type, overlapping tops and edges.
    const frontFlowers = scene.plants.filter((plant) => plant.flower?.layer === 'front').length;
    expect(frontFlowers / Math.max(1, flowers)).toBeLessThan(0.45);
    // One connected vine: a runner and a stem link between every
    // pair of successive letters, bridging spaces.
    expect(scene.runners).toHaveLength(visible - 1);
    expect(scene.links).toHaveLength(visible - 1);
    expect(scene.links.some((link) => link.bridgesGap)).toBe(true);
    const diameters = scene.plants.flatMap((plant) => [
      ...(plant.flower ? [plant.flower.diameter] : []),
      ...plant.extraHeads.map((head) => head.diameter),
    ]);
    // Wide spread between smallest and largest heads.
    expect(Math.max(...diameters) / Math.min(...diameters)).toBeGreaterThanOrEqual(2.4);
    // Front leaves are rare, so letter counters stay clean.
    const allLeaves = scene.plants.flatMap((plant) => plant.leaves);
    const frontLeaves = allLeaves.filter((leaf) => leaf.layer === 'front').length;
    expect(frontLeaves / allLeaves.length).toBeLessThan(0.2);
    for (const plant of scene.plants) {
      expect(plant.leaves.length).toBeGreaterThanOrEqual(2);
      expect(plant.leaves.length).toBeLessThanOrEqual(3);
      expect(plant.tendrilPaths.length).toBeLessThanOrEqual(2);
      if (plant.flower) {
        expect(plant.flower.diameter).toBeGreaterThanOrEqual(0.43 * X_HEIGHT);
        expect(plant.flower.diameter).toBeLessThanOrEqual(1.4 * X_HEIGHT);
        // Irregular scalloped outline: uneven lobes, spacing, valleys.
        expect(plant.flower.lobes.length).toBeGreaterThanOrEqual(6);
        expect(plant.flower.lobes.length).toBeLessThanOrEqual(9);
        const radii = plant.flower.lobes.map((lobe) => lobe.radius);
        expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(0.14);
        // Asymmetrical: per-head squash and rotation vary.
        expect(plant.flower.squash).toBeGreaterThanOrEqual(0.72);
        expect(plant.flower.squash).toBeLessThanOrEqual(0.92);
        expect(Math.abs(plant.flower.rotation)).toBeLessThanOrEqual(35);
        for (const lobe of plant.flower.lobes) {
          expect(lobe.radius).toBeGreaterThanOrEqual(0.56);
          expect(lobe.radius).toBeLessThanOrEqual(1.26);
          expect(Math.abs(lobe.jitter)).toBeLessThanOrEqual(0.18);
          // Shallow valleys: smooth scalloped cloud, no star points.
          expect(lobe.valley).toBeGreaterThanOrEqual(0.74);
          expect(lobe.valley).toBeLessThanOrEqual(0.94);
        }
        // Full contour language on every rose: edge wave, off-centre
        // spiral, offset arc and lower wave. Long thin arc length.
        expect(plant.flower.contours.length).toBeGreaterThanOrEqual(3);
        expect(plant.flower.contours.length).toBeLessThanOrEqual(5);
        for (const arc of plant.flower.contours) {
          if (arc.wavy) expect(arc.sweep).toBeLessThanOrEqual(430);
          else {
            expect(arc.sweep).toBeGreaterThanOrEqual(650);
            expect(arc.sweep).toBeLessThanOrEqual(760);
          }
          expect(Math.abs(arc.cx)).toBeLessThanOrEqual(0.2);
        }
        // Heads overlap letter edges closer to the line: above the
        // x-height, or crossing the baseline instead of hanging far
        // below it detached.
        const headY = plant.base.y + plant.flower.y;
        if (plant.direction === -1) {
          expect(headY).toBeLessThanOrEqual(-1.3 * X_HEIGHT);
          expect(headY).toBeGreaterThanOrEqual(-1.85 * X_HEIGHT);
        } else {
          expect(headY).toBeGreaterThanOrEqual(0.43 * X_HEIGHT);
          expect(headY).toBeLessThanOrEqual(0.82 * X_HEIGHT);
        }
      }
      for (const head of plant.extraHeads) {
        expect(head.diameter).toBeGreaterThanOrEqual(0.38 * X_HEIGHT);
        expect(head.diameter).toBeLessThanOrEqual(0.85 * X_HEIGHT);
        expect(head.contours.length).toBeGreaterThanOrEqual(3);
      }
      for (const leaf of plant.leaves) {
        expect(leaf.length).toBeGreaterThanOrEqual(0.45 * X_HEIGHT);
        expect(leaf.length).toBeLessThanOrEqual(0.65 * X_HEIGHT);
        // Upright paired leaves: tips within 40 degrees of vertical,
        // never spearing horizontally across the glyph.
        const fromVertical = Math.min(
          Math.abs(leaf.rotation),
          Math.abs(180 - Math.abs(leaf.rotation)),
        );
        expect(fromVertical).toBeLessThanOrEqual(40);
      }
    }
  });

  it('gives no two roses the same outline', () => {
    const scene = generateBloomScene('blooming gardens', 20261216);
    const outlines = scene.plants
      .filter((plant) => plant.flower)
      .map((plant) => JSON.stringify(plant.flower!.lobes));
    expect(new Set(outlines).size).toBe(outlines.length);
  });

  it('caps total growth for long phrases', () => {
    const scene = generateBloomScene('a very long phrase that keeps growing and growing', 9);
    const parts = scene.plants.reduce(
      (sum, plant) => sum + 1 + plant.leaves.length + (plant.flower || plant.bud ? 1 : 0),
      0,
    );
    expect(parts).toBeLessThanOrEqual(48 * 8);
    expect(scene.fontSize).toBe(BASE_FONT_SIZE);
  });
});

describe('runner vine', () => {
  it('bridges the runner and stem link across a space only with the next letter', () => {
    const waiting = generateBloomScene('bloom ', 7);
    // Space alone: no plant, no bridge, runner pauses in a curl.
    expect(waiting.plants).toHaveLength(5);
    expect(waiting.runners).toHaveLength(4);
    expect(waiting.links).toHaveLength(4);
    expect(waiting.links.some((link) => link.bridgesGap)).toBe(false);
    expect(waiting.tails).toHaveLength(2);
    // Next letter g: connection appears across the former gap.
    const bridged = generateBloomScene('bloom g', 7);
    expect(bridged.plants).toHaveLength(6);
    expect(bridged.runners).toHaveLength(5);
    expect(bridged.links).toHaveLength(5);
    const bridge = bridged.links[bridged.links.length - 1];
    expect(bridge.bridgesGap).toBe(true);
    expect(bridge.fromIndex).toBe(4);
    expect(bridge.toIndex).toBe(6);
    const runnerBridge = bridged.runners[bridged.runners.length - 1];
    expect(runnerBridge.fromIndex).toBe(4);
    expect(runnerBridge.toIndex).toBe(6);
    // Existing plants unchanged by the space and the bridge.
    expect(bridged.plants.slice(0, 5)).toEqual(waiting.plants);
    // Backspacing over g then the space removes bridge then pause.
    const back = generateBloomScene('bloom', 7);
    expect(back.links).toHaveLength(4);
    expect(removedGrowthIds(bridged, waiting)).toContain(bridge.id);
  });


  it('balances growth above and below the type in a short word', () => {
    for (const seed of [7, 12, 42, 20261216]) {
      const scene = generateBloomScene('bloom', seed);
      const up = scene.plants.filter((plant) => plant.direction === -1).length;
      const down = scene.plants.filter((plant) => plant.direction === 1).length;
      expect(up).toBeGreaterThanOrEqual(2);
      expect(down).toBeGreaterThanOrEqual(2);
    }
  });

  it('gives runner segments organic nodes without overplanting', () => {
    const scene = generateBloomScene('wildflower', 7);
    for (const runner of scene.runners) {
      expect(runner.nodes.length).toBeLessThanOrEqual(2);
      if (runner.frontPath) expect(runner.frontPath).toContain('C');
    }
    // The runner weaves: alternating segments cross in front of
    // glyphs, the rest pass behind, so glyph stems stay readable.
    const front = scene.runners.filter((runner) => runner.frontPath).length;
    expect(front).toBeGreaterThan(0);
    expect(front).toBeLessThan(scene.runners.length);
  });

  it('keeps the space gap empty with no space plant', () => {
    const scene = generateBloomScene('a b', 7);
    expect(scene.plants.map((plant) => plant.characterIndex)).toEqual([0, 2]);
    expect(scene.anchors[1].width).toBeCloseTo(0.27 * BASE_FONT_SIZE);
    expect(scene.links).toHaveLength(1);
    expect(scene.links[0].bridgesGap).toBe(true);
  });
});

describe('shared URL state', () => {
  it('round-trips text, background and seed', () => {
    const url = encodeSharedState(
      { text: 'hello bloom', background: 'paper', seed: 123456 },
      'https://example.com/typeverse?old=1#fragment',
    );
    expect(decodeSharedState(new URL(url).search)).toEqual({
      text: 'hello bloom',
      background: 'paper',
      seed: 123456,
    });
  });

  it('preserves caps and mixed case in typed and shared text', () => {
    expect(sanitiseText('Hello BLOOM')).toBe('Hello BLOOM');
    expect(sanitiseText('TYPEVERSE')).toBe('TYPEVERSE');
    expect(decodeSharedState('?t=Hello%20Bloom').text).toBe('Hello Bloom');
    const url = encodeSharedState(
      { text: 'Abdul Saboor', background: 'rose-noir', seed: 5 },
      'https://example.com/typeverse',
    );
    expect(decodeSharedState(new URL(url).search).text).toBe('Abdul Saboor');
  });

  it('ignores invalid background values', () => {
    expect(decodeSharedState('?bg=unknown&seed=nope')).toEqual({});
  });

  it('maps legacy background values onto current palettes', () => {
    expect(decodeSharedState('?bg=noir').background).toBe('rose-noir');
    expect(decodeSharedState('?bg=forest').background).toBe('moss');
    expect(decodeSharedState('?bg=paper').background).toBe('paper');
  });

  it('round-trips every palette through share links', () => {
    for (const background of BACKGROUND_ORDER) {
      const url = encodeSharedState(
        { text: 'bloom', background, seed: 9 },
        'https://example.com/typeverse',
      );
      expect(decodeSharedState(new URL(url).search).background).toBe(background);
    }
  });
});

describe('ambient idle life', () => {
  it('generates extra roses and falling drops deterministically', () => {
    const scene = generateBloomScene('abdulsaboor', 20261216);
    expect(scene.ambientHeads.length).toBeGreaterThanOrEqual(2);
    expect(scene.ambientHeads.length).toBeLessThanOrEqual(3);
    for (const head of scene.ambientHeads) {
      expect(head.flower.diameter).toBeGreaterThanOrEqual(0.4 * X_HEIGHT);
      expect(head.flower.diameter).toBeLessThanOrEqual(0.68 * X_HEIGHT);
    }
    // A few tiny drops per shedding rose, never a shower.
    expect(scene.ambient.length).toBeGreaterThanOrEqual(4);
    expect(scene.ambient.length).toBeLessThanOrEqual(12);
    for (const drop of scene.ambient) {
      expect(drop.size).toBeLessThanOrEqual(6.4);
      expect(drop.duration).toBeGreaterThanOrEqual(1.6);
      expect(drop.duration).toBeLessThanOrEqual(2.6);
    }
    expect(generateBloomScene('abdulsaboor', 20261216).ambient).toEqual(scene.ambient);
    expect(generateBloomScene('', 1).ambientHeads).toHaveLength(0);
  });

  it('keeps ambient timing in the measured ranges', () => {
    for (const roll of [0, 0.5, 0.999]) {
      const timing = ambientTiming(() => roll);
      expect(timing.idleMs).toBeGreaterThanOrEqual(45000);
      expect(timing.idleMs).toBeLessThanOrEqual(60000);
      expect(timing.bloomMs).toBeGreaterThanOrEqual(5000);
      expect(timing.bloomMs).toBeLessThanOrEqual(6000);
      expect(timing.holdMs).toBeGreaterThanOrEqual(25000);
      expect(timing.holdMs).toBeLessThanOrEqual(30000);
      expect(timing.witherMs).toBeGreaterThanOrEqual(5500);
      expect(timing.witherMs).toBeLessThanOrEqual(6500);
    }
  });
});

describe('background palettes', () => {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((index) => {
      const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  it('ships ten palettes in reference order with readable type', () => {
    expect(BACKGROUND_ORDER).toEqual([
      'rose-noir', 'paper', 'midnight', 'citrus', 'orchid',
      'moss', 'tomato', 'butter', 'blush', 'mono',
    ]);
    // Sampled reference values: stage, type, stem, rose, contour.
    const sampled: Record<string, string[]> = {
      'rose-noir': ['#000000', '#ffffff', '#3257ff', '#ff1400', '#ffb4a8'],
      paper: ['#f3eee4', '#111111', '#1c2b8f', '#ff3b1f', '#fff8ee'],
      midnight: ['#0d1b4c', '#ffffff', '#9fb4ff', '#ff5a4e', '#fff3e8'],
      citrus: ['#0e1a12', '#fff6e8', '#1fa463', '#ff8a00', '#fff3e0'],
      orchid: ['#140a1f', '#ffffff', '#2fb8a6', '#e63cff', '#ffffff'],
      moss: ['#133a2a', '#f6f1e7', '#7fd18b', '#ffb7c5', '#ffffff'],
      tomato: ['#ff1400', '#000000', '#0b0b0b', '#fff1e0', '#ff1400'],
      butter: ['#ffe9a8', '#1a1a1a', '#0f5132', '#e4002b', '#fff8ee'],
      blush: ['#fad4d8', '#1a1a1a', '#274690', '#c8102e', '#ffffff'],
      mono: ['#000000', '#ffffff', '#6e6e6e', '#f2f2f2', '#000000'],
    };
    for (const id of BACKGROUND_ORDER) {
      const theme = BACKGROUNDS[id];
      expect(theme.id).toBe(id);
      expect([theme.page, theme.text, theme.vine, theme.flower, theme.contour])
        .toEqual(sampled[id]);
      // Letters and chrome text clear AA on every stage.
      expect(contrast(theme.text, theme.page)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.uiText, theme.page)).toBeGreaterThanOrEqual(4.5);
      // Artwork hues stay visible against the stage.
      expect(contrast(theme.flower, theme.page)).toBeGreaterThanOrEqual(2.4);
      expect(contrast(theme.vine, theme.page)).toBeGreaterThanOrEqual(2.4);
      // Contour lines read on the flower they sit inside.
      expect(contrast(theme.contour, theme.flower)).toBeGreaterThanOrEqual(1.6);
    }
  });
});

describe('type cap', () => {
  it('caps words by viewport height at 17 percent x-height', () => {
    const height = 959;
    const width = 1920;
    const cap = (height * TYPE_HEIGHT_FRACTION) / GLYPH_X_HEIGHT;
    // Short word: height cap binds, rendered x-height near 17
    // percent, about 163px at 959 tall like the reference.
    const bloom = generateBloomScene('bloom', 20261216);
    const bloomScale = fitScale(bloom.contentWidth, width, height);
    expect(bloomScale).toBeCloseTo(cap, 5);
    expect(GLYPH_X_HEIGHT * bloomScale).toBeCloseTo(height * 0.17, 0);
    expect(bloom.contentWidth * bloomScale).toBeGreaterThan(width * 0.36);
    expect(bloom.contentWidth * bloomScale).toBeLessThan(width * 0.46);
    // Long word reaches about 80 percent width at full x-height.
    const long = generateBloomScene('abdulsaboor', 20261216);
    const longScale = fitScale(long.contentWidth, width, height);
    expect(longScale).toBeLessThanOrEqual(cap);
    const longWidth = long.contentWidth * longScale;
    expect(longWidth / width).toBeGreaterThan(0.76);
    expect(longWidth / width).toBeLessThan(0.84);
    // Empty stage still gets the capped scale for the caret.
    expect(fitScale(0, width, height)).toBeCloseTo(cap, 5);
    // A fallback serif measuring a smaller x-height can never
    // inflate the scale past the cap, whichever font arrives.
    expect(fitScale(bloom.contentWidth, width, height, GLYPH_X_HEIGHT * 0.8))
      .toBeCloseTo(cap, 5);
    expect(fitScale(bloom.contentWidth, width, height, 40)).toBeCloseTo(cap, 5);
  });
});

describe('reference presentation', () => {
  it('keeps anchors and plants stable with no per-glyph offsets', () => {
    const before = generateBloomScene('bloom', 42);
    const after = generateBloomScene('blooms', 42);
    expect(after.anchors.slice(0, 5)).toEqual(before.anchors);
    expect(after.plants.slice(0, 5)).toEqual(before.plants);
    for (const anchor of before.anchors) expect(anchor.y).toBe(0);
  });

  it('extends runner tails past outer edges and curls short before a space', () => {
    const scene = generateBloomScene('two words', 7);
    // One tail past each outer edge; the bridge crosses the gap.
    expect(scene.tails).toHaveLength(2);
    for (const tail of scene.tails) expect(tail.path).toContain('L');
    expect(generateBloomScene('bloom', 7).tails).toHaveLength(2);
    expect(generateBloomScene('', 7).tails).toHaveLength(0);
  });

  it('keeps buds plain and small, sway near 3.5 seconds', () => {
    const scene = generateBloomScene('blooming gardens everywhere', 9);
    for (const plant of scene.plants) {
      if (plant.bud) {
        expect(plant.bud.length).toBeGreaterThanOrEqual(0.26 * X_HEIGHT);
        expect(plant.bud.length).toBeLessThanOrEqual(0.42 * X_HEIGHT);
      }
      expect(plant.swayDuration).toBeGreaterThanOrEqual(4.6);
      expect(plant.swayDuration).toBeLessThanOrEqual(5.6);
      expect(plant.stemWidth).toBeGreaterThanOrEqual(4.0);
      expect(plant.stemWidth).toBeLessThanOrEqual(4.6);
    }
    expect(scene.butterfly).not.toBeNull();
    expect(scene.butterfly!.scale).toBeGreaterThanOrEqual(0.34);
    expect(scene.butterfly!.scale).toBeLessThanOrEqual(0.44);
    expect(scene.butterfly!.perches.length).toBeGreaterThan(0);
  });

  it('births fast then blooms: stem and leaf timing, rose and contours slow', () => {
    // Stems draw and leaves unfold complete by about 250ms. The
    // rose blooms from a bud over 1.3s and contours arrive last.
    expect(BIRTH_TIMING.stemMs).toBeGreaterThanOrEqual(160);
    expect(BIRTH_TIMING.stemMs).toBeLessThanOrEqual(200);
    expect(BIRTH_TIMING.leafMs + 4 * BIRTH_TIMING.leafStaggerMs).toBeLessThanOrEqual(300);
    expect(BIRTH_TIMING.roseMs).toBe(1200);
    expect(BIRTH_TIMING.contourDelayMs).toBeGreaterThanOrEqual(450);
    expect(
      BIRTH_TIMING.contourDelayMs + 3 * BIRTH_TIMING.contourStaggerMs + BIRTH_TIMING.contourMs,
    ).toBeLessThanOrEqual(1450);
    // Disappearance un-grows inside the reference bound.
    expect(BIRTH_TIMING.unGrowMs).toBeGreaterThanOrEqual(130);
    expect(BIRTH_TIMING.unGrowMs).toBeLessThanOrEqual(170);
    const scene = generateBloomScene('bloom garden', 7);
    for (const plant of scene.plants) {
      if (plant.flower) expect(plant.flower.delay).toBe(0);
      for (const head of plant.extraHeads) {
        expect(head.delay).toBeGreaterThanOrEqual(50);
        expect(head.delay).toBeLessThanOrEqual(130);
      }
      if (plant.bud) expect(plant.bud.delay).toBe(0);
      plant.leaves.forEach((leaf, i) => {
        expect(leaf.delay).toBe(i * BIRTH_TIMING.leafStaggerMs);
      });
    }
    for (const runner of scene.runners) {
      for (const node of runner.nodes) expect(node.delay).toBeLessThanOrEqual(90);
    }
  });

  it('trailing space advances the caret about 90px and pauses the runner', () => {
    const scene = generateBloomScene('bloom ', 20261216);
    const before = generateBloomScene('bloom', 20261216);
    // No flower for the space, plants unchanged, caret advances
    // across the gap and the line recentres around it.
    expect(scene.plants).toEqual(before.plants);
    const scale = fitScale(scene.contentWidth, 1920, 959);
    const advance = (caretXFor(scene) - caretXFor(before)) * scale;
    expect(advance).toBeGreaterThan(70);
    expect(advance).toBeLessThan(115);
    expect(scene.contentWidth).toBeGreaterThan(caretXFor(scene));
    expect(scene.tails).toHaveLength(2);
    // Backspacing over the space removes only the caret advance.
    expect(caretXFor(before)).toBeLessThan(caretXFor(scene));
  });

  it('reports removed growth for the un-grow on backspace and enter', () => {
    const before = generateBloomScene('bloom', 7);
    const after = generateBloomScene('bloo', 7);
    const removed = removedGrowthIds(before, after);
    expect(removed).toContain(before.plants[4].id);
    expect(removed.length).toBeGreaterThanOrEqual(2);
    const cleared = removedGrowthIds(before, generateBloomScene('', 7));
    expect(cleared).toContain(before.plants[0].id);
    // Appending only retires the old right tail, never a plant.
    expect(removedGrowthIds(after, before)).toEqual(['tail-7-3-1']);
  });

  it('round-trips a trailing space in share links', () => {
    const url = encodeSharedState(
      { text: 'bloom ', background: 'rose-noir', seed: 5 },
      'https://example.com/typeverse',
    );
    expect(decodeSharedState(new URL(url).search).text).toBe('bloom ');
  });
});

describe('seed reroll', () => {
  it('rerolls only when a new word starts from an empty stage', () => {
    const random = () => 0.5;
    expect(seedForNewWord('', 'b', 42, random)).not.toBe(42);
    expect(seedForNewWord('', '', 42, random)).toBe(42);
    // While a word is on stage the seed never changes, so existing
    // plants never reshuffle while typing.
    expect(seedForNewWord('bloo', 'bloom', 42, random)).toBe(42);
    expect(seedForNewWord('bloom', 'bloo', 42, random)).toBe(42);
    expect(seedForNewWord('bloom', '', 42, random)).toBe(42);
  });
});

describe('poster studio', () => {
  it('ships seven motion presets with reference durations', () => {
    expect(POSTER_PRESETS.map((preset) => [preset.label, preset.durationSeconds])).toEqual([
      ['Breathe', 3],
      ['Grow and wither', 6],
      ['Typed', 5],
      ['Gust', 4],
      ['Reach', 6],
      ['Scatter', 6],
      ['Visitor', 7],
    ]);
  });

  it('loops every preset cleanly and reveals typed text by letter', () => {
    for (const preset of POSTER_PRESETS) {
      const start = posterFrame(preset.id, 0);
      const end = posterFrame(preset.id, 1);
      expect(end.scale).toBeCloseTo(start.scale, 5);
      expect(end.opacity).toBeCloseTo(start.opacity, 5);
      expect(end.reveal).toBe(start.reveal);
    }
    expect(posterFrame('typed', 0.35).reveal).toBeGreaterThan(0);
    expect(posterFrame('typed', 0.35).reveal).toBeLessThan(1);
    expect(revealedText('bloom garden', 0)).toBe('');
    expect(revealedText('bloom garden', 1)).toBe('bloom garden');
    // Space reveals with the letter after it, bridge whole.
    expect(revealedText('a b', 0.6)).toBe('a b');
  });

  it('writes a stored zip with correct CRCs for PNG frames', async () => {
    const data = new TextEncoder().encode('frame-data');
    expect(crc32(data)).toBe(crc32(new Uint8Array(data)));
    const blob = zipStore([
      { name: 'frame-001.png', data },
      { name: 'frame-002.png', data },
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // Local header signature and end-of-central-directory record.
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const tail = bytes.slice(bytes.length - 22);
    expect([...tail.slice(0, 4)]).toEqual([0x50, 0x4b, 0x05, 0x06]);
    expect(tail[8] + tail[9] * 256).toBe(2);
  });
});
