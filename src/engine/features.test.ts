import { describe, expect, it } from 'vitest';
import {
  applyStyleUrl,
  clampStyleParams,
  hintForStyle,
  parseStyleUrl,
  sliderForStyle,
  sliderInputValue,
  sliderParamValue,
  STYLE_ORDER,
} from './styleModes';
import {
  EXPORT_FRAMES,
  PNG_SCALE,
  exportDuration,
  exportMotionFrame,
  exportSaveButtonLabel,
  exportSaveLabel,
  exportSpecLine,
  frameSpec,
  mapPrunedIdsForLine,
  wrapForFrame,
} from './exportPanel';
import {
  duoPoses,
  fallingOpacity,
  fallingPopScale,
  initialButterflyDuo,
  makeFallingRose,
  makePopDrops,
  popDropOpacity,
  stepButterflyDuo,
  stepFallingRoses,
  stepPopDrops,
} from './life';
import { generateBloomScene } from './scene';
import { decodeSharedState, encodeSharedState, removeLastCodePoint, sanitiseText } from './urlState';
import { LOOP_MIME_CANDIDATES, loopBitrate, loopExtension } from './recordLoop';
import { embedFontInSvg } from './fontEmbed';

describe('style modes and URL params', () => {
  it('keeps only Original, Cross-stitch and Crayon', () => {
    expect(STYLE_ORDER).toEqual(['original', 'cross-stitch', 'crayon']);
  });

  it('parses the Midnight reference URL', () => {
    const parsed = parseStyleUrl('?p=midnight&spx=20.0&crw=0.018&tw=0.0220');
    expect(parsed.background).toBe('midnight');
    expect(parsed.params.spx).toBe(20);
    expect(parsed.params.crw).toBeCloseTo(0.018);
    expect(parsed.style).toBe('original');
  });

  it('lands legacy Thread and Ink links on Original and drops old params', () => {
    const parsed = parseStyleUrl('?p=rose-noir&style=ink&tw=0.0220&pw=0.014&pen=0.009');
    expect(parsed.style).toBe('original');
    const url = applyStyleUrl('https://example.com/?style=ink&tw=0.0220&pw=0.014&pen=0.009',
      'rose-noir', parsed.style, parsed.params);
    const rewritten = new URL(url);
    expect(rewritten.searchParams.get('style')).toBeNull();
    expect(rewritten.searchParams.has('tw')).toBe(false);
    expect(rewritten.searchParams.has('pw')).toBe(false);
    expect(rewritten.searchParams.has('pen')).toBe(false);
  });

  it('clamps out-of-range slider values and resets invalid ones', () => {
    const clamped = clampStyleParams({ spx: 99, crw: 0 });
    expect(clamped.spx).toBe(36);
    expect(clamped.crw).toBe(0.014);
    expect(clampStyleParams({ spx: 1 }).spx).toBe(4);
    expect(clampStyleParams({ crw: 0.09 }).crw).toBe(0.045);
  });

  it('writes params immediately while preserving other URL state', () => {
    const url = applyStyleUrl(
      'https://example.com/cosmic?t=bloom&seed=42',
      'midnight',
      'crayon',
      { spx: 12, crw: 0.03 },
    );
    const parsed = new URL(url);
    expect(parsed.searchParams.get('t')).toBe('bloom');
    expect(parsed.searchParams.get('seed')).toBe('42');
    expect(parsed.pathname).toBe('/cosmic/midnight/crayon');
    expect(parsed.searchParams.has('p')).toBe(false);
    expect(parsed.searchParams.has('style')).toBe(false);
    expect(parsed.searchParams.get('spx')).toBe('12.0');
    expect(parsed.searchParams.get('crw')).toBe('0.030');
    expect(parsed.searchParams.has('tw')).toBe(false);
    expect(parsed.searchParams.has('pw')).toBe(false);
    expect(parsed.searchParams.has('pen')).toBe(false);
    expect(decodeSharedState(url).style).toBe('crayon');
    expect(decodeSharedState(url).background).toBe('midnight');
  });

  it('drops legacy pen params and lands Ink on Original', () => {
    const parsed = parseStyleUrl('?style=ink&pw=0.009&pen=0.014');
    expect(parsed.style).toBe('original');
    const url = applyStyleUrl('https://example.com/?style=ink&pw=0.009&pen=0.014',
      'midnight', parsed.style, parsed.params);
    const rewritten = new URL(url);
    expect(rewritten.searchParams.get('style')).toBeNull();
    expect(rewritten.searchParams.has('pw')).toBe(false);
    expect(rewritten.searchParams.has('pen')).toBe(false);
  });

  it('gives each style its slider and backspace verb', () => {
    expect(sliderForStyle('original')).toBeNull();
    expect(sliderForStyle('cross-stitch')?.label).toBe('Stitch');
    expect(sliderForStyle('cross-stitch')?.ariaLabel).toBe('Stitches per x-height');
    expect(sliderForStyle('cross-stitch')?.showValue).toBe(true);
    expect(sliderForStyle('cross-stitch')?.format(20)).toBe('20.0');
    expect(sliderForStyle('crayon')?.label).toBe('Crayon');
    expect(sliderForStyle('crayon')?.showValue).toBe(true);
    expect(hintForStyle('original')).toContain('type a word to grow · tap a rose · drag to prune · backspace withers · enter clears');
    expect(hintForStyle('cross-stitch')).toContain('backspace unstitches');
    expect(hintForStyle('crayon')).toContain('backspace rubs out');
  });

  it('reverses the stitch slider and steps crayon from its left stop', () => {
    const stitch = sliderForStyle('cross-stitch')!;
    expect(stitch.step).toBe(0.1);
    expect(stitch.reversed).toBe(true);
    // Thumb rests mid-track at spx 20. Five ArrowRight presses
    // move it right and lower spx to 19.5, chunkier crosses.
    let input = sliderInputValue(stitch, 20);
    expect(input).toBe((stitch.min + stitch.max) / 2);
    for (let i = 0; i < 5; i += 1) input += stitch.step;
    expect(sliderParamValue(stitch, input)).toBeCloseTo(19.5);
    expect(sliderInputValue(stitch, 4)).toBe(stitch.max);
    const crayon = sliderForStyle('crayon')!;
    expect(crayon.step).toBe(0.001);
    expect(sliderParamValue(crayon, crayon.min + crayon.step)).toBeCloseTo(0.015);
  });
});

describe('export panel specs', () => {
  it('ships the five frame specs with 4:5 available as default size', () => {
    expect(EXPORT_FRAMES.map((f) => [f.id, f.width, f.height])).toEqual([
      ['screen', 1920, 960],
      ['1:1', 1080, 1080],
      ['4:5', 1080, 1350],
      ['9:16', 1080, 1920],
      ['16:9', 1920, 1080],
    ]);
    expect(frameSpec('4:5').width * PNG_SCALE).toBe(2160);
    expect(frameSpec('4:5').height * PNG_SCALE).toBe(2700);
  });

  it('scales loop durations with text length', () => {
    expect(exportDuration('sway', 'ABDUL SABOOR')).toBe(3.4);
    expect(exportDuration('grow', 'ABDUL SABOOR')).toBe(6);
    expect(exportDuration('typed', 'ABDUL SABOOR')).toBe(5.5);
    expect(exportDuration('sway', 'bloom')).toBeLessThan(3.4);
    expect(exportDuration('grow', 'a much longer garden phrase here')).toBeGreaterThan(6);
  });

  it('wraps portrait frames and keeps wide frames on one line', () => {
    expect(wrapForFrame('ABDUL SABOOR', 'screen')).toEqual(['ABDUL SABOOR']);
    expect(wrapForFrame('ABDUL SABOOR', '1:1')).toEqual(['ABDUL', 'SABOOR']);
    expect(wrapForFrame('ABDUL SABOOR', '4:5')).toEqual(['ABDUL', 'SABOOR']);
    expect(wrapForFrame('ABDUL SABOOR', '9:16')).toEqual(['ABDUL', 'SABOOR']);
    expect(wrapForFrame('blooming gardens everywhere', '9:16').length).toBeGreaterThan(2);
  });

  it('never truncates long text when wrapping export lines', () => {
    const text = 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuv';
    for (const frame of ['1:1', '9:16', '4:5'] as const) {
      expect(wrapForFrame(text, frame).join('')).toBe(text);
    }
  });

  it('labels save modes and specs exactly', () => {
    expect(exportSaveLabel('loop')).toBe('Loop video');
    expect(exportSaveLabel('still')).toBe('Still PNG');
    expect(exportSaveLabel('vector')).toBe('Vector SVG');
    expect(exportSaveButtonLabel('loop')).toBe('Save video');
    expect(exportSaveButtonLabel('still')).toBe('Save PNG');
    expect(exportSaveButtonLabel('vector')).toBe('Save SVG');
    expect(exportSpecLine('loop', '4:5', 'sway', 'ABDUL SABOOR')).toBe('1080 \u00d7 1350 \u00b7 3.4s \u00b7 30fps target');
  });

  it('motion frames loop and typed reveals', () => {
    for (const motion of ['sway', 'grow', 'typed'] as const) {
      const start = exportMotionFrame(motion, 0);
      const end = exportMotionFrame(motion, 1);
      expect(end.scale).toBeCloseTo(start.scale, 5);
      expect(end.reveal).toBeGreaterThanOrEqual(start.reveal);
    }
    // Grow reveals sequentially, then holds full.
    expect(exportMotionFrame('grow', 0).reveal).toBe(0);
    expect(exportMotionFrame('grow', 0.26).reveal).toBeGreaterThan(0.3);
    expect(exportMotionFrame('grow', 0.26).reveal).toBeLessThan(0.8);
    expect(exportMotionFrame('grow', 0.7).reveal).toBe(1);
    expect(exportMotionFrame('typed', 0.36).reveal).toBeGreaterThan(0.3);
    expect(exportMotionFrame('typed', 0.36).reveal).toBeLessThan(0.8);
    expect(exportMotionFrame('typed', 0.75).reveal).toBe(1);
    expect(exportMotionFrame('typed', 0.99).reveal).toBeLessThan(0.05);
    for (const at of [0, 0.36, 0.9, 1]) {
      const typed = exportMotionFrame('typed', at);
      expect(typed.scale).toBe(1);
      expect(typed.rotateDeg).toBe(0);
      expect(typed.translateY).toBe(0);
    }
  });
});

describe('loop recorder helpers', () => {
  it('tries MP4 candidates before WebM and labels by real mime', () => {
    const firstWebm = LOOP_MIME_CANDIDATES.findIndex((m) => m.startsWith('video/webm'));
    expect(LOOP_MIME_CANDIDATES.slice(0, firstWebm).every((m) => m.startsWith('video/mp4'))).toBe(true);
    expect(loopExtension('video/mp4;codecs=avc1.640028')).toBe('mp4');
    expect(loopExtension('video/webm;codecs=vp9')).toBe('webm');
  });

  it('scales bitrate by frame size within sane bounds', () => {
    expect(loopBitrate(1080, 1080)).toBeGreaterThan(2_500_000);
    expect(loopBitrate(1080, 1920)).toBeLessThanOrEqual(8_000_000);
    expect(loopBitrate(320, 240)).toBe(2_500_000);
  });

  it('embeds the font css into export svg markup', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';
    expect(embedFontInSvg(svg, "@font-face{font-family:'Playfair Display'}"))
      .toContain("<style>@font-face{font-family:'Playfair Display'}</style><rect/>");
    expect(embedFontInSvg(svg, '')).toBe(svg);
  });
});

describe('butterfly lifecycle', () => {
  const perches = [
    { x: 100, y: -180 },
    { x: 520, y: -210 },
    { x: 900, y: -160 },
  ];
  const bounds = { minX: -420, maxX: 1420, minY: -560, maxY: 420 };
  const step = (duo: ReturnType<typeof initialButterflyDuo>, seconds: number, from = 0) => {
    let state = duo;
    const frames = Math.round(seconds * 60);
    for (let i = 0; i < frames; i += 1) {
      state = stepButterflyDuo(state, perches, bounds, 1 / 60, from + i / 60, () => 0.5);
    }
    return state;
  };

  it('flies in from offscreen, perches lonely, then a visitor joins to play', () => {
    let duo = initialButterflyDuo(perches, bounds, 4);
    expect(duo.lonely.pose.x).toBeLessThan(bounds.minX);
    expect(duo.lonely.pose.mode).toBe('enter');
    expect(duo.visitor.pose.visible).toBe(false);
    duo = step(duo, 8);
    expect(duo.lonely.pose.mode).toBe('perch');
    expect(duoPoses(duo)).toHaveLength(1);
    // First perch event is a visit: two butterflies playing.
    const phases = new Set<string>();
    for (let i = 0; i < 60 * 30; i += 1) {
      duo = stepButterflyDuo(duo, perches, bounds, 1 / 60, 8 + i / 60, () => 0.5);
      phases.add(duo.phase);
      if (duo.phase === 'play') break;
    }
    expect(phases.has('visitor-enter')).toBe(true);
    expect(duo.phase).toBe('play');
    expect(duoPoses(duo)).toHaveLength(2);
    expect(duo.lonely.pose.mode).toBe('play');
    expect(duo.visitor.pose.mode).toBe('play');
  });

  it('visitor leaves through the edge and lonely settles again', () => {
    let duo = initialButterflyDuo(perches, bounds, 4);
    duo = step(duo, 40);
    // Run until play ends and the visitor is away, checking the
    // visitor is only ever invisible once past the edge.
    let sawPlay = duo.phase === 'play';
    for (let i = 0; i < 60 * 60 && !(sawPlay && duo.visitor.pose.mode === 'away'); i += 1) {
      duo = stepButterflyDuo(duo, perches, bounds, 1 / 60, 40 + i / 60, () => 0.5);
      if (duo.phase === 'play') sawPlay = true;
      if (!duo.visitor.pose.visible) {
        expect(
          duo.visitor.pose.x < bounds.minX || duo.visitor.pose.x > bounds.maxX,
        ).toBe(true);
      }
    }
    expect(sawPlay).toBe(true);
    expect(duo.visitor.pose.mode).toBe('away');
    duo = step(duo, 8, 100);
    expect(duo.lonely.pose.visible).toBe(true);
  });

  it('flies out when the garden clears and returns when it regrows', () => {
    let duo = initialButterflyDuo(perches, bounds, 4);
    // First perch is short now, so the visitor arrives sooner.
    duo = step(duo, 9);
    expect(duo.lonely.pose.mode).toBe('perch');
    for (let i = 0; i < 60 * 20 && duo.lonely.pose.mode !== 'away'; i += 1) {
      duo = stepButterflyDuo(duo, [], bounds, 1 / 60, 14 + i / 60, () => 0.5);
      if (!duo.lonely.pose.visible) {
        expect(
          duo.lonely.pose.x < bounds.minX || duo.lonely.pose.x > bounds.maxX,
        ).toBe(true);
      }
    }
    expect(duo.lonely.pose.mode).toBe('away');
    expect(duoPoses(duo)).toHaveLength(0);
    duo = step(duo, 10, 40);
    expect(duo.lonely.pose.visible).toBe(true);
    expect(duo.lonely.pose.x).toBeGreaterThan(bounds.minX - 120);
  });
});

describe('popping roses and drops', () => {
  it('edit roses pop with overshoot, tumble, fall and shrink instead of fading', () => {
    const scene = generateBloomScene('ABDUL SABOOR', 20261216);
    const heads = scene.plants.flatMap((plant) => [
      ...(plant.flower ? [plant.flower] : []),
      ...plant.extraHeads,
    ]);
    expect(heads.length).toBeGreaterThanOrEqual(14);
    const edit = makeFallingRose(heads[0], 100, -160, () => 0.5, undefined, 'edit');
    expect(edit.vy).toBeLessThan(0);
    let roses = [edit];
    roses = stepFallingRoses(roses, 0.1);
    expect(fallingPopScale(roses[0])).toBeGreaterThan(1.15);
    expect(fallingOpacity(roses[0])).toBe(1);
    expect(roses[0].y).toBeLessThan(-160);
    for (let i = 0; i < 6; i += 1) roses = stepFallingRoses(roses, 0.1);
    expect(roses[0].y).toBeGreaterThan(-160);
    expect(fallingPopScale(roses[0])).toBeLessThan(0.8);
    for (let i = 0; i < 8 && roses.length > 0; i += 1) {
      roses = stepFallingRoses(roses, 0.1);
    }
    expect(roses).toHaveLength(0);
    const ambient = makeFallingRose(heads[0], 100, -160, () => 0.5);
    expect(ambient.lifeSeconds).toBeGreaterThanOrEqual(1.7);
    expect(ambient.lifeSeconds).toBeLessThanOrEqual(2.4);
  });

  it('drops pop off, scatter, fall and clear', () => {
    let drops = makePopDrops(200, -180, 5, () => 0.5);
    expect(drops).toHaveLength(5);
    expect(drops.some((drop) => drop.petal)).toBe(true);
    drops = stepPopDrops(drops, 0.12);
    expect(drops.every((drop) => popDropOpacity(drop) === 1)).toBe(true);
    const roseY = -180;
    for (let i = 0; i < 5; i += 1) drops = stepPopDrops(drops, 0.1);
    expect(drops.length).toBeGreaterThan(0);
    expect(Math.max(...drops.map((drop) => drop.y))).toBeGreaterThan(roseY);
    for (let i = 0; i < 12 && drops.length > 0; i += 1) {
      drops = stepPopDrops(drops, 0.1);
    }
    expect(drops).toHaveLength(0);
  });
});


describe('v32 bug audit regressions', () => {
  it('round-trips pruned growth through share links', () => {
    const url = encodeSharedState({
      text: 'bloom garden', background: 'paper', seed: 7,
      prunedIds: ['plant-7-0-b', 'tail-7-11-1', 'bogus'],
    }, 'https://example.com/typeverse');
    const decoded = decodeSharedState(url);
    expect(decoded.prunedIds).toEqual(['plant-7-0-b', 'tail-7-11-1']);
  });

  it('maps pruned growth into wrapped export lines', () => {
    const lines = ['bloom', 'garden'];
    expect([...mapPrunedIdsForLine(['plant-7-0-b'], 'bloom garden', lines, 0, 7)])
      .toEqual(['plant-7-0-b']);
    expect([...mapPrunedIdsForLine(['plant-7-6-g', 'tail-7-11-1'], 'bloom garden', lines, 1, 7)])
      .toEqual([`plant-${7 + 7919}-0-g`, `tail-${7 + 7919}-5-1`]);
  });

  it('never leaves a lone surrogate after astral backspace', () => {
    expect(removeLastCodePoint('𐍈𐍈𐍈')).toBe('𐍈𐍈');
    expect(sanitiseText('𐍈\ud800x')).toBe('𐍈x');
  });

  it('samples tail and tendril hit geometry along the drawn path', () => {
    const scene = generateBloomScene('bloom garden', 7);
    expect(scene.tails.every((tail) => tail.hitPoints.length > 20)).toBe(true);
    const withTendrils = scene.plants.filter((plant) => plant.tendrilPaths.length > 0);
    expect(withTendrils.length).toBeGreaterThan(0);
    expect(withTendrils.every((plant) => plant.hitPolylines.length > 1)).toBe(true);
  });

  it('pulls a butterfly back to the edge after a drastic resize', () => {
    const bounds = { minX: -200, maxX: 600, minY: -500, maxY: 300 };
    let duo = initialButterflyDuo([{ x: 100, y: -140 }], bounds, 7);
    duo.lonely.pose.x = 5000;
    duo.lonely.pose.y = -4000;
    duo = stepButterflyDuo(duo, [{ x: 100, y: -140 }], bounds, 1 / 60, 1, () => 0.5);
    expect(duo.lonely.pose.x).toBeLessThanOrEqual(bounds.maxX + 110);
    expect(duo.lonely.pose.y).toBeGreaterThanOrEqual(bounds.minY - 110);
    expect(duo.lonely.pose.visible).toBe(true);
  });
});
