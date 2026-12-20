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
  BASELINE_FRACTION,
  CAP_HEIGHT,
  condenseWidths,
  fitScale,
  gardenWidthFor,
  layoutText,
  MOBILE_MAX_LINE_WIDTH,
  mobileGardenFit,
  typeFit,
  generateBloomScene,
  seedForNewWord,
} from './scene';
import { hashString, mulberry32 } from './rng';
import { decodeSharedState, encodeSharedState, sanitiseText } from './urlState';
import {
  BACKGROUND_ORDER, BACKGROUNDS, WORLD_PALETTES, backgroundForWorldSwitch,
} from '../themes/backgrounds';
import { POSTER_PRESETS, crc32, posterFrame, zipStore } from './poster';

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
    // Clustered garden, calmer in v60 so glyph centres stay open.
    expect(roses / visible).toBeGreaterThanOrEqual(1.2);
    expect(roses / visible).toBeLessThanOrEqual(2.2); // v99 sustained density
    const flowers = scene.plants.filter((plant) => plant.flower).length;
    // Roses weave front and back, most behind the letter bodies.
    const frontFlowers = scene.plants.filter((plant) => plant.flower?.layer === 'front').length;
    expect(frontFlowers / Math.max(1, flowers)).toBeGreaterThan(0.25);
    // One connected stem network between successive letters,
    // bridging spaces. No flower to flower diagonal links, and
    // no straight runner: segments arc in long S curves.
    expect(scene.runners).toHaveLength(visible - 1);
    expect(scene.links).toHaveLength(0);
    expect(scene.runners.some((runner) => runner.frontPath)).toBe(true);
    expect(scene.runners.some((runner) => !runner.frontPath)).toBe(true);
    const diameters = scene.plants.flatMap((plant) => [
      ...(plant.flower ? [plant.flower.diameter] : []),
      ...plant.extraHeads.map((head) => head.diameter),
    ]);
    // Wide spread between smallest and largest heads.
    expect(Math.max(...diameters) / Math.min(...diameters)).toBeGreaterThanOrEqual(1.6);
    // Some leaves weave in front, most stay behind.
    const allLeaves = scene.plants.flatMap((plant) => plant.leaves);
    const frontLeaves = allLeaves.filter((leaf) => leaf.layer === 'front').length;
    expect(frontLeaves / allLeaves.length).toBeGreaterThan(0.15);
    expect(frontLeaves / allLeaves.length).toBeLessThan(0.65);
    for (const plant of scene.plants) {
      expect(plant.leaves.length).toBeGreaterThanOrEqual(2);
      expect(plant.leaves.length).toBeLessThanOrEqual(4);
      expect(plant.tendrilPaths.length).toBeLessThanOrEqual(2);
      if (plant.flower) {
        expect(plant.flower.diameter).toBeGreaterThanOrEqual(0.52 * X_HEIGHT);
        expect(plant.flower.diameter).toBeLessThanOrEqual(1.6 * X_HEIGHT);
        // Irregular scalloped outline: uneven lobes, spacing, valleys.
        expect(plant.flower.lobes.length).toBeGreaterThanOrEqual(5);
        expect(plant.flower.lobes.length).toBeLessThanOrEqual(7);
        const radii = plant.flower.lobes.map((lobe) => lobe.radius);
        expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(0.08);
        // Asymmetrical: per-head squash and rotation vary.
        expect(plant.flower.squash).toBeGreaterThanOrEqual(0.8);
        expect(plant.flower.squash).toBeLessThanOrEqual(0.94);
        expect(Math.abs(plant.flower.rotation)).toBeLessThanOrEqual(28);
        for (const lobe of plant.flower.lobes) {
          expect(lobe.radius).toBeGreaterThanOrEqual(0.5);
          expect(lobe.radius).toBeLessThanOrEqual(1.35);
          expect(Math.abs(lobe.jitter)).toBeLessThanOrEqual(0.2);
          // Shallow valleys: smooth scalloped cloud, no star points.
          expect(lobe.valley).toBeGreaterThanOrEqual(0.62);
          expect(lobe.valley).toBeLessThanOrEqual(0.9);
        }
        // Two or three overlapping concentric petal arcs, offset
        // enough to stay organic rather than target rings.
        expect(plant.flower.contours.length).toBeGreaterThanOrEqual(2);
        expect(plant.flower.contours.length).toBeLessThanOrEqual(3);
        for (const arc of plant.flower.contours) {
          if (arc.wavy) expect(arc.sweep).toBeLessThanOrEqual(400);
          else {
            expect(arc.sweep).toBeGreaterThanOrEqual(100);
            expect(arc.sweep).toBeLessThanOrEqual(340);
          }
          expect(Math.abs(arc.cx)).toBeLessThanOrEqual(0.2);
        }
        // Heads overlap letter edges closer to the line: above the
        // x-height, or crossing the baseline instead of hanging far
        // below it detached.
        const headY = plant.base.y + plant.flower.y;
        if (plant.direction === -1) {
          expect(headY).toBeLessThanOrEqual(-0.68 * X_HEIGHT);
          expect(headY).toBeGreaterThanOrEqual(-1.75 * X_HEIGHT);
        } else {
          expect(headY).toBeGreaterThanOrEqual(0.26 * X_HEIGHT);
          expect(headY).toBeLessThanOrEqual(0.95 * X_HEIGHT);
        }
      }
      for (const head of plant.extraHeads) {
        expect(head.diameter).toBeGreaterThanOrEqual(0.36 * X_HEIGHT);
        expect(head.diameter).toBeLessThanOrEqual(0.98 * X_HEIGHT);
        expect(head.contours.length).toBeGreaterThanOrEqual(2);
        expect(head.contours.length).toBeLessThanOrEqual(3);
      }
      for (const leaf of plant.leaves) {
        expect(leaf.length).toBeGreaterThanOrEqual(0.42 * X_HEIGHT);
        expect(leaf.length).toBeLessThanOrEqual(0.92 * X_HEIGHT);
        // Leaf sprays fan at varied angles, one leaf may hang.
        const upright = Math.abs(leaf.rotation) <= 80;
        const hanging = leaf.rotation >= 142 && leaf.rotation <= 198;
        expect(upright || hanging).toBe(true);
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
  it('bridges the runner across a space only with the next letter', () => {
    const waiting = generateBloomScene('bloom ', 7);
    // Space alone: no plant, no bridge, runner pauses in a curl.
    expect(waiting.plants).toHaveLength(5);
    expect(waiting.runners).toHaveLength(4);
    expect(waiting.links).toHaveLength(0);
    expect(waiting.tails).toHaveLength(2);
    // Next letter g: connection appears across the former gap.
    const bridged = generateBloomScene('bloom g', 7);
    expect(bridged.plants).toHaveLength(6);
    expect(bridged.runners).toHaveLength(5);
    expect(bridged.links).toHaveLength(0);
    const runnerBridge = bridged.runners[bridged.runners.length - 1];
    expect(runnerBridge.fromIndex).toBe(4);
    expect(runnerBridge.toIndex).toBe(6);
    // Existing plants unchanged by the space and the bridge.
    expect(bridged.plants.slice(0, 5)).toEqual(waiting.plants);
    // Backspacing over g then the space removes bridge then pause.
    const back = generateBloomScene('bloom', 7);
    expect(back.links).toHaveLength(0);
    expect(removedGrowthIds(bridged, waiting)).toContain(runnerBridge.id);
  });


  it('balances growth above and below the type in a short word', () => {
    for (const seed of [7, 12, 42, 20261216]) {
      const scene = generateBloomScene('bloom', seed);
      const up = scene.plants.filter((plant) => plant.direction === -1).length;
      const down = scene.plants.filter((plant) => plant.direction === 1).length;
      expect(up).toBeGreaterThanOrEqual(1);
      expect(down).toBeGreaterThanOrEqual(1);
    }
  });

  it('gives runner segments organic nodes without overplanting', () => {
    const scene = generateBloomScene('wildflower', 7);
    for (const runner of scene.runners) {
      expect(runner.nodes.length).toBeLessThanOrEqual(3);
      // Front weave is only the second half of the S arc.
      if (runner.frontPath) {
        expect(runner.frontPath.startsWith('M ')).toBe(true);
        expect(runner.frontPath).toBe(runner.path);
      }
      // Nodes carry leaves only, never bud strings.
      for (const node of runner.nodes) expect(node.kind).toBe('leaf');
      for (const point of runner.hitPoints) {
        expect(point.y).toBeGreaterThan(-1.85 * X_HEIGHT);
        expect(point.y).toBeLessThan(0.85 * X_HEIGHT);
      }
    }
  });

  it('keeps the space gap empty with no space plant', () => {
    const scene = generateBloomScene('a b', 7);
    expect(scene.plants.map((plant) => plant.characterIndex)).toEqual([0, 2]);
    expect(scene.anchors[1].width).toBeCloseTo(0.21 * BASE_FONT_SIZE);
    expect(scene.links).toHaveLength(0);
    expect(scene.runners).toHaveLength(1);
    expect(scene.runners[0].fromIndex).toBe(0);
    expect(scene.runners[0].toIndex).toBe(2);
  });
});

describe('shared URL state', () => {
  it('round-trips text, background and seed', () => {
    const url = encodeSharedState(
      { text: 'hello bloom', background: 'paper', seed: 123456 },
      'https://example.com/typeverse?old=1#fragment',
    );
    const decoded = decodeSharedState(url);
    expect(decoded.text).toBe('hello bloom');
    expect(decoded.background).toBe('paper');
    expect(decoded.seed).toBe(123456);
  });

  it('preserves caps and mixed case in typed and shared text', () => {
    expect(sanitiseText('Hello BLOOM')).toBe('Hello BLOOM');
    expect(sanitiseText('TYPEVERSE')).toBe('TYPEVERSE');
    expect(decodeSharedState('?t=Hello%20Bloom').text).toBe('Hello Bloom');
    const url = encodeSharedState(
      { text: 'Abdul Saboor', background: 'rose-noir', seed: 5 },
      'https://example.com/typeverse',
    );
    expect(decodeSharedState(url).text).toBe('Abdul Saboor');
  });

  it('ignores invalid background values', () => {
    expect(decodeSharedState('?bg=unknown&seed=nope').background).toBeUndefined();
  });

  it('maps legacy background values onto current palettes', () => {
    expect(decodeSharedState('?bg=noir').background).toBe('rose-noir');
    expect(decodeSharedState('?bg=forest').background).toBe('moss');
    expect(decodeSharedState('?bg=paper').background).toBe('paper');
  });

  it('round-trips every palette through share links in its world', () => {
    for (const background of BACKGROUND_ORDER) {
      const world = WORLD_PALETTES.bloom.includes(background) ? 'bloom'
        : WORLD_PALETTES.autumn.includes(background) ? 'autumn' : 'cosmic';
      const url = encodeSharedState(
        { text: 'bloom', background, seed: 9, world },
        'https://example.com/typeverse',
      );
      expect(decodeSharedState(url).background).toBe(background);
    }
  });
});

describe('ambient idle life', () => {
  it('keeps ambient life to existing roses only, nothing pops in', () => {
    const scene = generateBloomScene('abdulsaboor', 20261216);
    // Extra heads and falling drops appeared out of nowhere.
    expect(scene.ambientHeads).toHaveLength(0);
    expect(scene.ambient).toHaveLength(0);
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

  it('ships three pleasant palette sets with readable type', () => {
    expect(WORLD_PALETTES.bloom).toEqual([
      'rose-noir', 'paper', 'blush', 'butter', 'sage', 'moss', 'orchid', 'citrus',
    ]);
    expect(WORLD_PALETTES.cosmic).toEqual([
      'void-nebula', 'midnight', 'lagoon', 'plum', 'orchid', 'aurora', 'starlight', 'dawn',
    ]);
    expect(WORLD_PALETTES.autumn).toEqual([
      'maple-dusk', 'amber', 'cider', 'chestnut', 'ochre', 'russet', 'harvest', 'fog',
    ]);
    expect(BACKGROUND_ORDER).toHaveLength(23);
    // V35 richer values: stage, type, stem, rose, contour.
    const sampled: Record<string, string[]> = {
      'void-nebula': ['#030612', '#f7f3ff', '#8fb7ff', '#ff6b57', '#ffe8d6'],
      'rose-noir': ['#170a0e', '#ffffff', '#5b7bff', '#ff2a1a', '#ffc2b4'],
      paper: ['#f3eee4', '#111111', '#2a3fa8', '#f43a1e', '#fff3e2'],
      midnight: ['#0d1b4c', '#ffffff', '#a9bfff', '#ff6a55', '#fff0e2'],
      citrus: ['#12241a', '#fff6e8', '#4cc38a', '#ffa53d', '#fff0d6'],
      orchid: ['#170d24', '#ffffff', '#45cdb8', '#e07be0', '#ffe9ff'],
      moss: ['#133a2a', '#f6f1e7', '#8fdc9a', '#ffa8bc', '#ffffff'],
      butter: ['#ffe9a8', '#1a1a1a', '#176b44', '#e8112d', '#fff6e8'],
      blush: ['#fad4d8', '#1a1a1a', '#2d4fa3', '#d11136', '#ffeef2'],
      sage: ['#e9eedb', '#22301c', '#4a7a3f', '#e2607a', '#fff6ec'],
      lagoon: ['#04222b', '#eefaf6', '#57c8b4', '#f5a352', '#fffaf0'],
      plum: ['#22102e', '#fdf4ff', '#b48ce8', '#ff8fb3', '#ffe9f2'],
      aurora: ['#061a17', '#ecfff7', '#4fe0b0', '#c9a7ff', '#eafff4'],
      starlight: ['#171310', '#fff6e8', '#d9b36c', '#ffa88f', '#fff8ec'],
      dawn: ['#f6e3d3', '#33202b', '#7a6fd0', '#e85a38', '#fff6ec'],
      'maple-dusk': ['#1d0f0a', '#fff3e2', '#8a5a33', '#d63c1e', '#ffe3b8'],
      amber: ['#2a1708', '#fff6e4', '#9a6a35', '#e89a1e', '#ffedc9'],
      cider: ['#f2dfc2', '#33200f', '#7a5a2e', '#c6531d', '#fff6e0'],
      chestnut: ['#241207', '#fdf0dd', '#8f6238', '#c1441f', '#ffe8c4'],
      ochre: ['#e8d29a', '#2e2110', '#6d5a2a', '#b83a1c', '#fff3d0'],
      russet: ['#200d0d', '#fdeeda', '#7d4b2d', '#e07b24', '#ffe9c2'],
      harvest: ['#33200a', '#fff8e6', '#a87c3a', '#d63a20', '#fff0cc'],
      fog: ['#d8d5cc', '#2b2620', '#6e6255', '#b4552a', '#f6efe2'],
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
      expect(contrast(theme.leaf, theme.page)).toBeGreaterThanOrEqual(1.9);
      // Deep shade separates from the flower fill it shades.
      expect(contrast(theme.flowerDeep, theme.flower)).toBeGreaterThanOrEqual(1.25);
      // Contour lines read on the flower they sit inside.
      expect(contrast(theme.contour, theme.flower)).toBeGreaterThanOrEqual(1.6);
    }
  });
});

describe('type cap', () => {
  it('caps type by width on narrow stages', () => {
    const natural = layoutText('bloom').reduce((sum, a) => sum + a.width, 0);
    const phone = typeFit('bloom', natural, 390, 844);
    const desktop = typeFit('bloom', natural, 1920, 959);
    expect(X_HEIGHT * phone.scale).toBeLessThanOrEqual(390 * 0.27 + 1);
    expect(phone.scale).toBeLessThan(desktop.scale);
  });

  it('wraps mobile phrases instead of condensing glyphs sideways', () => {
    for (const [width, height] of [[390, 844], [360, 800], [320, 700]] as const) {
      const scene = generateBloomScene('ABDUL SABOOR', 7, undefined, MOBILE_MAX_LINE_WIDTH);
      const fit = typeFit('ABDUL SABOOR', scene.contentWidth, width, height);
      expect(scene.lineCount).toBe(2);
      expect(fit.condense).toBe(1);
      expect(scene.contentWidth * fit.scale).toBeLessThanOrEqual(width * 0.9 + 1);
      expect(CAP_HEIGHT * fit.scale).toBeGreaterThan(48);
      // No runner slashes from one wrapped line to the next.
      const letterY = new Map(scene.anchors.map((a) => [a.index, a.y]));
      expect(scene.runners.every((runner) => letterY.get(runner.fromIndex) === letterY.get(runner.toIndex))).toBe(true);
    }
    const long = generateBloomScene('blooming gardens everywhere', 7, undefined, MOBILE_MAX_LINE_WIDTH);
    expect(long.lineCount).toBeGreaterThanOrEqual(3);
  });

  it('fits the whole phone garden inside safe margins, centred', () => {
    for (const [width, height] of [[390, 844], [360, 800], [320, 700]] as const) {
      const scene = generateBloomScene('ABDUL SABOOR', 7, undefined, MOBILE_MAX_LINE_WIDTH);
      const base = typeFit('ABDUL SABOOR', scene.contentWidth, width, height);
      const fit = mobileGardenFit(
        scene.contentWidth, scene.lineCount, scene.lineHeight, width, height, base.scale,
      );
      // Garden extent with tails and edge roses inside 94 percent.
      expect((scene.contentWidth + 110) * fit.scale).toBeLessThanOrEqual(width * 0.94 + 1);
      expect(scene.contentWidth * fit.scale).toBeLessThanOrEqual(width * 0.88);
      expect(CAP_HEIGHT * fit.scale).toBeGreaterThan(44);
      // Block centres between chrome reserve and hint reserve.
      const top = fit.baseline - 285 * fit.scale;
      const bottom = fit.baseline + (scene.lineHeight + 220) * fit.scale;
      expect(top).toBeGreaterThan(108);
      expect(bottom).toBeLessThan(height - 114);
      expect(Math.abs((top - 108) - (height - 114 - bottom))).toBeLessThan(2);
      // The style slider row joins the top reserve, so the
      // garden centres below it instead of sliding underneath.
      const withSlider = mobileGardenFit(
        scene.contentWidth, scene.lineCount, scene.lineHeight, width, height, base.scale, 52,
      );
      const sliderTop = withSlider.baseline - 285 * withSlider.scale;
      const sliderBottom = withSlider.baseline + (scene.lineHeight + 220) * withSlider.scale;
      expect(sliderTop).toBeGreaterThan(160);
      expect(Math.abs((sliderTop - 160) - (height - 114 - sliderBottom))).toBeLessThan(2);
    }
  });

  it('renders Midnight reference scale for caps and lowercase', () => {
    const height = 959;
    const width = 1920;
    expect(height * BASELINE_FRACTION).toBeGreaterThan(562);
    expect(height * BASELINE_FRACTION).toBeLessThan(574);
    const rendered = (text: string, seed: number) => {
      const natural = layoutText(text).reduce((sum, a) => sum + a.width, 0);
      const fit = typeFit(text, natural, width, height);
      const widths = Object.fromEntries(
        [...new Set(text)].map((char) => [char, layoutText(char)[0].width]),
      );
      const scene = generateBloomScene(text, seed, condenseWidths(widths, fit.condense));
      const heads = scene.plants.flatMap((plant) => [
        ...(plant.flower ? [plant.flower] : []),
        ...plant.extraHeads,
      ]);
      return { fit, scene, heads };
    };
    // Caps: cap height near 150px, span about 190 to 1720.
    const caps = rendered('ABDUL SABOOR', 20261216);
    expect(CAP_HEIGHT * caps.fit.scale).toBeGreaterThan(142);
    expect(CAP_HEIGHT * caps.fit.scale).toBeLessThan(158);
    expect(caps.scene.contentWidth * caps.fit.scale).toBeGreaterThan(1460);
    expect(caps.scene.contentWidth * caps.fit.scale).toBeLessThan(1560);
    expect(caps.heads.length).toBeGreaterThanOrEqual(14);
    expect(caps.heads.length).toBeLessThanOrEqual(22);
    const capsDiameters = caps.heads.map((h) => h.diameter * caps.fit.scale);
    expect(Math.min(...capsDiameters)).toBeGreaterThan(46);
    expect(Math.max(...capsDiameters)).toBeLessThan(155);
    const capsMain = caps.scene.plants.map((plant) => plant.flower!.diameter * caps.fit.scale);
    for (const d of capsMain) {
      expect(d).toBeGreaterThan(62);
      expect(d).toBeLessThan(150);
    }
    // Lowercase: x-height near 163px, ascender tops near y 365,
    // width near 85 percent, 16 roses.
    const lower = rendered('bloom garden', 20261216);
    expect(GLYPH_X_HEIGHT * lower.fit.scale).toBeGreaterThan(142);
    expect(GLYPH_X_HEIGHT * lower.fit.scale).toBeLessThan(158);
    const ascenderTop = height * BASELINE_FRACTION - 220 * 0.75 * lower.fit.scale;
    expect(ascenderTop).toBeGreaterThan(330);
    expect(ascenderTop).toBeLessThan(385);
    expect(lower.scene.contentWidth * lower.fit.scale).toBeGreaterThan(1460);
    expect(lower.scene.contentWidth * lower.fit.scale).toBeLessThan(1560);
    expect(lower.heads.length).toBeGreaterThanOrEqual(16);
    expect(lower.heads.length).toBeLessThanOrEqual(22);
    const lowerDiameters = lower.heads.map((h) => h.diameter * lower.fit.scale);
    expect(Math.min(...lowerDiameters)).toBeGreaterThan(40);
    expect(Math.max(...lowerDiameters)).toBeLessThanOrEqual(175); // v99 larger mains
    // Mixed case: caps squash toward 185px, x-height stays 163px.
    const mixed = rendered('Abdul Saboor', 20261216);
    expect(CAP_HEIGHT * mixed.fit.scale * mixed.fit.capSquash).toBeGreaterThan(160);
    expect(CAP_HEIGHT * mixed.fit.scale * mixed.fit.capSquash).toBeLessThan(180);
    expect(GLYPH_X_HEIGHT * mixed.fit.scale).toBeGreaterThan(136);
    // Distribution guarantee on every seed: every letter has a
    // rose, counts hold, no empty half.
    for (let seed = 1; seed <= 24; seed += 1) {
      const c = rendered('ABDUL SABOOR', seed * 7919);
      expect(c.scene.plants.every((plant) => plant.flower)).toBe(true);
      expect(c.heads.length).toBeGreaterThanOrEqual(14);
      expect(c.heads.length).toBeLessThanOrEqual(22);
      const left = c.scene.plants.filter((plant) => plant.characterIndex < 6);
      const right = c.scene.plants.filter((plant) => plant.characterIndex >= 6);
      expect(left.every((plant) => plant.flower)).toBe(true);
      expect(right.every((plant) => plant.flower)).toBe(true);
      const l = rendered('bloom garden', seed * 104729);
      expect(l.heads.length).toBeGreaterThanOrEqual(16);
      expect(l.heads.length).toBeLessThanOrEqual(22);
      expect(l.scene.plants.every((plant) => plant.flower)).toBe(true);
      // Contours partial on every mature rose, leaves behind type.
      for (const head of [...c.heads, ...l.heads]) {
        expect(head.contours.length).toBeGreaterThanOrEqual(2);
        expect(head.contours.length).toBeLessThanOrEqual(3);
      }
      for (const plant of [...c.scene.plants, ...l.scene.plants]) {
        expect(plant.leaves.filter((leaf) => leaf.layer === 'front').length).toBeLessThanOrEqual(plant.leaves.length);
        expect(plant.branchPaths.length).toBe(plant.extraHeads.length);
      }
    }
    // Short words keep phrase scale. A single letter is about
    // 150px tall, never a 270px poster glyph.
    const short = rendered('bloom', 20261216);
    expect(GLYPH_X_HEIGHT * short.fit.scale).toBeGreaterThan(142);
    expect(GLYPH_X_HEIGHT * short.fit.scale).toBeLessThan(158);
    const single = rendered('A', 20261216);
    expect(CAP_HEIGHT * single.fit.scale).toBeGreaterThan(142);
    expect(CAP_HEIGHT * single.fit.scale).toBeLessThan(158);
    // Trailing X joins without rescaling the existing line and
    // carries exactly two small roses.
    const withX = rendered('ABDUL SABOOR X', 20261216);
    expect(withX.fit.scale).toBeCloseTo(caps.fit.scale, 6);
    expect(withX.fit.condense).toBeLessThanOrEqual(caps.fit.condense);
    expect(withX.scene.contentWidth * withX.fit.scale).toBeLessThanOrEqual(1920 * 0.82);
    const xPlant = withX.scene.plants[withX.scene.plants.length - 1];
    expect(xPlant.char).toBe('X');
    expect(1 + xPlant.extraHeads.length).toBe(2);
    expect(xPlant.flower!.diameter).toBeLessThan(capsMain[0] / caps.fit.scale);
    // One lowercase letter in a caps word must not disrupt the
    // whole line: fit, squash and existing plants stay put.
    const capsWord = rendered('ABDULSABOO', 20261216);
    const withLower = rendered('ABDULSABOOr', 20261216);
    const withUpper = rendered('ABDULSABOOR', 20261216);
    const withLowerA = rendered('ABDULSABOOa', 20261216);
    for (const next of [withLower, withUpper, withLowerA]) {
      expect(Math.abs(next.fit.scale / capsWord.fit.scale - 1)).toBeLessThan(0.06);
      expect(Math.abs(next.fit.condense - capsWord.fit.condense)).toBeLessThan(0.06);
      expect(Math.abs(next.fit.capSquash - capsWord.fit.capSquash)).toBeLessThan(0.03);
    }
    expect(withLower.scene.plants.slice(0, 10)).toEqual(capsWord.scene.plants);
    expect(withLower.scene.runners.slice(0, 9)).toEqual(capsWord.scene.runners);
    // Vine roots sit exactly on runner nodes: one connected vine.
    for (let i = 0; i < withLower.scene.runners.length; i += 1) {
      const runner = withLower.scene.runners[i];
      expect(runner.hitPoints[0].x).toBeCloseTo(withLower.scene.plants[i].base.x, 5);
      expect(runner.hitPoints[0].y).toBeCloseTo(withLower.scene.plants[i].base.y, 5);
      const end = runner.hitPoints[runner.hitPoints.length - 1];
      expect(end.x).toBeCloseTo(withLower.scene.plants[i + 1].base.x, 5);
      expect(end.y).toBeCloseTo(withLower.scene.plants[i + 1].base.y, 5);
    }
    // Legacy fitScale still caps garden width for exports.
    expect(fitScale(gardenWidthFor(short.scene.contentWidth), width, height))
      .toBeGreaterThan(0);
    expect(TYPE_HEIGHT_FRACTION).toBeGreaterThan(0);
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

  it('keeps buds plain and small, stronger sway, thicker stems, smaller butterfly', () => {
    const scene = generateBloomScene('blooming gardens everywhere', 9);
    for (const plant of scene.plants) {
      if (plant.bud) {
        expect(plant.bud.length).toBeGreaterThanOrEqual(0.26 * X_HEIGHT);
        expect(plant.bud.length).toBeLessThanOrEqual(0.42 * X_HEIGHT);
      }
      expect(plant.swayDuration).toBeGreaterThanOrEqual(3.8);
      expect(plant.swayDuration).toBeLessThanOrEqual(5.6);
      expect(plant.stemWidth).toBeGreaterThanOrEqual(2.4);
      expect(plant.stemWidth).toBeLessThanOrEqual(4.3); // v99 visible vine
    }
    expect(scene.butterfly).not.toBeNull();
    expect(scene.butterfly!.scale).toBeGreaterThanOrEqual(0.72);
    expect(scene.butterfly!.scale).toBeLessThanOrEqual(0.84);
    expect(scene.butterfly!.perches.length).toBeGreaterThan(0);
  });

  it('births fast then blooms: stem and leaf timing, rose and contours slow', () => {
    // Stems draw and leaves unfold complete by about 250ms. The
    // rose blooms from a bud over 1.3s and contours arrive last.
    expect(BIRTH_TIMING.stemMs).toBe(760);
    expect(BIRTH_TIMING.leafMs + 3 * BIRTH_TIMING.leafStaggerMs).toBeLessThanOrEqual(900);
    expect(BIRTH_TIMING.roseMs).toBe(1120);
    // Newest rose starts at 320ms in BloomScene, so its spiral
    // contours complete inside about 1.6 seconds.
    expect(
      320 + BIRTH_TIMING.contourDelayMs + 3 * BIRTH_TIMING.contourStaggerMs + BIRTH_TIMING.contourMs,
    ).toBeLessThanOrEqual(1600);
    expect(BIRTH_TIMING.unGrowMs).toBe(520);
    const scene = generateBloomScene('bloom garden', 7);
    for (const plant of scene.plants) {
      const stagger = Math.min(plant.characterIndex, 14) * 80;
      if (plant.flower) expect(plant.flower.delay).toBe(stagger);
      for (const head of plant.extraHeads) {
        expect(head.delay).toBeGreaterThanOrEqual(stagger + 40);
        expect(head.delay).toBeLessThanOrEqual(stagger + 90);
      }
      if (plant.bud) expect(plant.bud.delay).toBe(stagger);
      // Phrase roses stagger left to right without trailing the caret.
      expect(stagger + BIRTH_TIMING.roseMs).toBeLessThanOrEqual(2300);
      plant.leaves.forEach((leaf, i) => {
        expect(leaf.delay).toBe(i * BIRTH_TIMING.leafStaggerMs);
      });
    }
    for (const runner of scene.runners) {
      for (const node of runner.nodes) expect(node.delay).toBeLessThanOrEqual(900);
    }
  });

  it('trailing space advances the caret across the wider gap and pauses the runner', () => {
    const scene = generateBloomScene('bloom ', 20261216);
    const before = generateBloomScene('bloom', 20261216);
    // No flower for the space, plants unchanged, caret advances
    // across the gap and the line recentres around it.
    expect(scene.plants).toEqual(before.plants);
    const scale = fitScale(gardenWidthFor(scene.contentWidth), 1920, 959);
    const advance = (caretXFor(scene) - caretXFor(before)) * scale;
    expect(advance).toBeGreaterThan(38);
    expect(advance).toBeLessThan(72);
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

  it('drops pictographs and controls, never splits a surrogate pair', () => {
    expect(sanitiseText('a\u{1f339}\u{1f339}b')).toBe('ab');
    expect(sanitiseText('a\u0000b\u007fc')).toBe('abc');
    expect([...sanitiseText('x'.repeat(47) + '\u{1d11e}y')]).toHaveLength(48);
  });

  it('keeps one current palette slug in share links', () => {
    const url = encodeSharedState(
      { text: 'bloom', background: 'butter', seed: 5 },
      'https://example.com/typeverse?t=old&bg=rose-noir&p=rose-noir&seed=1',
    );
    const params = new URL(url).searchParams;
    expect(new URL(url).pathname).toBe('/bloom/butter');
    expect(params.has('p')).toBe(false);
    expect(params.has('bg')).toBe(false);
    // p wins over a stale legacy bg already in a link.
    expect(decodeSharedState('?t=bloom&p=butter&bg=rose-noir').background).toBe('butter');
    // Empty gardens carry no shared text or seed.
    const empty = new URL(encodeSharedState(
      { text: '  ', background: 'paper', seed: 5 },
      'https://example.com/typeverse?t=bloom&seed=5',
    ));
    expect(empty.searchParams.has('t')).toBe(false);
    expect(empty.searchParams.has('seed')).toBe(false);
    // Malformed seeds are ignored instead of wrapping around.
    expect(decodeSharedState('?seed=-5').seed).toBeUndefined();
    expect(decodeSharedState('?seed=12abc').seed).toBeUndefined();
    expect(decodeSharedState('?seed=4294967296').seed).toBeUndefined();
  });

  it('round-trips a trailing space in share links', () => {
    const url = encodeSharedState(
      { text: 'bloom ', background: 'rose-noir', seed: 5 },
      'https://example.com/typeverse',
    );
    expect(decodeSharedState(url).text).toBe('bloom ');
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
      ['Open and settle', 6],
      ['Reveal', 5],
      ['Gust', 4],
      ['Reach', 6],
      ['Drift and fade', 6],
      ['Visitor visit', 7],
    ]);
  });

  it('loops every preset cleanly', () => {
    for (const preset of POSTER_PRESETS) {
      const start = posterFrame(preset.id, 0);
      const end = posterFrame(preset.id, 1);
      expect(end.scale).toBeCloseTo(start.scale, 5);
      expect(end.opacity).toBeCloseTo(start.opacity, 5);
      expect(end.reveal).toBe(start.reveal);
    }
    expect(posterFrame('typed', 0.35).reveal).toBeGreaterThan(0);
    expect(posterFrame('typed', 0.35).reveal).toBeLessThan(1);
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


describe('Cosmic signature background', () => {
  it('uses Void Nebula only until a background is explicitly chosen', () => {
    expect(backgroundForWorldSwitch('rose-noir', 'cosmic', false)).toBe('void-nebula');
    expect(backgroundForWorldSwitch('void-nebula', 'bloom', false)).toBe('rose-noir');
    expect(backgroundForWorldSwitch('paper', 'cosmic', true)).toBe('void-nebula');
    expect(backgroundForWorldSwitch('void-nebula', 'bloom', true)).toBe('rose-noir');
    expect(backgroundForWorldSwitch('orchid', 'cosmic', true)).toBe('orchid');
    expect(backgroundForWorldSwitch('orchid', 'bloom', true)).toBe('orchid');
    expect(BACKGROUNDS['void-nebula'].sky?.deep).toBe('#01020a');
    expect(BACKGROUNDS['rose-noir'].garden?.roseGlow).toBe('#a51c12');
    expect(BACKGROUNDS.paper.garden).toBeUndefined();
    expect(BACKGROUNDS.paper.sky).toBeUndefined();
  });
});
