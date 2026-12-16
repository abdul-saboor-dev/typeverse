import { describe, expect, it } from 'vitest';
import {
  applyStyleUrl,
  clampStyleParams,
  hintForStyle,
  parseStyleUrl,
  sliderForStyle,
  sliderInputValue,
  sliderParamValue,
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
  wrapForFrame,
} from './exportPanel';
import {
  fallingOpacity,
  initialButterfly,
  makeFallingRose,
  stepButterfly,
  stepFallingRoses,
} from './life';
import { generateBloomScene } from './scene';

describe('style modes and URL params', () => {
  it('parses the Midnight reference URL', () => {
    const parsed = parseStyleUrl('?p=midnight&spx=20.0&crw=0.018&tw=0.0220');
    expect(parsed.background).toBe('midnight');
    expect(parsed.params.spx).toBe(20);
    expect(parsed.params.crw).toBeCloseTo(0.018);
    expect(parsed.params.tw).toBeCloseTo(0.022);
    expect(parsed.style).toBe('original');
  });

  it('clamps out-of-range slider values and resets invalid ones', () => {
    const clamped = clampStyleParams({ spx: 99, crw: 0, tw: 1, pw: Number.NaN });
    expect(clamped.spx).toBe(36);
    expect(clamped.crw).toBe(0.018);
    expect(clamped.tw).toBe(0.022);
    expect(clamped.pw).toBe(0.011);
    expect(clampStyleParams({ spx: 1 }).spx).toBe(4);
    expect(clampStyleParams({ crw: 0.09 }).crw).toBe(0.04);
    expect(clampStyleParams({ tw: 0.001 }).tw).toBe(0.009);
    expect(clampStyleParams({ pw: 0.001 }).pw).toBe(0.007);
    expect(clampStyleParams({ pw: 0.09 }).pw).toBe(0.018);
  });

  it('writes params immediately while preserving other URL state', () => {
    const url = applyStyleUrl(
      'https://example.com/typeverse?t=bloom&seed=42',
      'midnight',
      'crayon',
      { spx: 12, crw: 0.03, tw: 0.015, pw: 0.011 },
    );
    const parsed = new URL(url);
    expect(parsed.searchParams.get('t')).toBe('bloom');
    expect(parsed.searchParams.get('seed')).toBe('42');
    expect(parsed.searchParams.get('p')).toBe('midnight');
    expect(parsed.searchParams.get('style')).toBe('crayon');
    expect(parsed.searchParams.get('spx')).toBe('12.0');
    expect(parsed.searchParams.get('crw')).toBe('0.030');
    expect(parsed.searchParams.get('tw')).toBe('0.0150');
    expect(parsed.searchParams.get('pw')).toBe('0.0110');
    expect(parsed.searchParams.has('pen')).toBe(false);
    const roundTrip = parseStyleUrl(parsed.search);
    expect(roundTrip.style).toBe('crayon');
    expect(roundTrip.background).toBe('midnight');
  });

  it('migrates the legacy pen param to pw', () => {
    expect(parseStyleUrl('?pen=0.014').params.pw).toBeCloseTo(0.014);
    expect(parseStyleUrl('?pw=0.009&pen=0.014').params.pw).toBeCloseTo(0.009);
    const url = applyStyleUrl('https://example.com/?pen=0.014', 'midnight', 'ink',
      { spx: 20, crw: 0.018, tw: 0.022, pw: 0.014 });
    const parsed = new URL(url);
    expect(parsed.searchParams.get('pw')).toBe('0.0140');
    expect(parsed.searchParams.has('pen')).toBe(false);
  });

  it('gives each style its slider and backspace verb', () => {
    expect(sliderForStyle('original')).toBeNull();
    expect(sliderForStyle('cross-stitch')?.label).toBe('Stitch');
    expect(sliderForStyle('cross-stitch')?.ariaLabel).toBe('Stitches per x-height');
    expect(sliderForStyle('cross-stitch')?.showValue).toBe(true);
    expect(sliderForStyle('cross-stitch')?.format(20)).toBe('20.0');
    expect(sliderForStyle('thread')?.label).toBe('Thread');
    expect(sliderForStyle('thread')?.showValue).toBe(false);
    expect(sliderForStyle('ink')?.label).toBe('Pen');
    expect(sliderForStyle('ink')?.key).toBe('pw');
    expect(sliderForStyle('ink')?.showValue).toBe(false);
    expect(sliderForStyle('crayon')?.label).toBe('Crayon');
    expect(sliderForStyle('crayon')?.showValue).toBe(false);
    expect(hintForStyle('original')).toContain('type to grow      space cuts      backspace withers      enter clears');
    expect(hintForStyle('cross-stitch')).toContain('backspace unstitches');
    expect(hintForStyle('thread')).toContain('backspace unstitches');
    expect(hintForStyle('ink')).toContain('backspace erases');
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
    expect(sliderParamValue(crayon, crayon.min + crayon.step)).toBeCloseTo(0.019);
    const thread = sliderForStyle('thread')!;
    expect(sliderInputValue(thread, 0.022)).toBe(thread.max);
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
    expect(wrapForFrame('ABDUL SABOOR', '4:5')).toEqual(['ABDUL SABOOR']);
    expect(wrapForFrame('ABDUL SABOOR', '9:16')).toEqual(['ABDUL', 'SABOOR']);
    expect(wrapForFrame('blooming gardens everywhere', '9:16').length).toBeGreaterThan(2);
  });

  it('labels save modes and specs exactly', () => {
    expect(exportSaveLabel('loop')).toBe('Loop MP4');
    expect(exportSaveLabel('still')).toBe('Still PNG');
    expect(exportSaveLabel('vector')).toBe('Vector SVG');
    expect(exportSaveButtonLabel('loop')).toBe('Save MP4');
    expect(exportSaveButtonLabel('still')).toBe('Save PNG');
    expect(exportSaveButtonLabel('vector')).toBe('Save SVG');
    expect(exportSpecLine('loop', '4:5', 'sway', 'ABDUL SABOOR')).toBe('1080 \u00d7 1350 \u00b7 3.4s \u00b7 30fps');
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
    expect(exportMotionFrame('typed', 0.9).reveal).toBe(1);
    for (const at of [0, 0.36, 0.9, 1]) {
      const typed = exportMotionFrame('typed', at);
      expect(typed.scale).toBe(1);
      expect(typed.rotateDeg).toBe(0);
      expect(typed.translateY).toBe(0);
    }
  });
});

describe('butterfly flight', () => {
  const perches = [
    { x: 100, y: -180 },
    { x: 520, y: -210 },
    { x: 900, y: -160 },
  ];

  it('perches with lazy wing open-close, then takes off in an arc', () => {
    let state = initialButterfly(perches, 3);
    state = { ...state, perchFor: 0.2 };
    const wings = new Set<number>();
    for (let i = 0; i < 12; i += 1) {
      state = stepButterfly(state, perches, 1 / 60, i / 60, () => 0.5);
      wings.add(Math.round(state.pose.wingOpen * 20));
    }
    expect(wings.size).toBeGreaterThan(1);
    expect(state.pose.flapHz).toBeLessThan(1.5);
    for (let i = 0; i < 40 && state.pose.mode === 'perch'; i += 1) {
      state = stepButterfly(state, perches, 1 / 60, 1 + i / 60, () => 0.5);
    }
    expect(state.pose.mode).not.toBe('perch');
    const yAtTakeoff = state.pose.y;
    for (let i = 0; i < 30; i += 1) {
      state = stepButterfly(state, perches, 1 / 60, 2 + i / 60, () => 0.5);
    }
    expect(state.pose.y).toBeLessThan(yAtTakeoff);
    expect(state.pose.flapHz).toBeGreaterThan(6);
  });

  it('flies a curved path, banks, and lands on another rose', () => {
    let state = initialButterfly(perches, 5);
    state = { ...state, perchFor: 0.01 };
    const points: { x: number; y: number }[] = [];
    let maxBank = 0;
    let sawFlight = false;
    for (let i = 0; i < 60 * 24; i += 1) {
      state = stepButterfly(state, perches, 1 / 60, i / 60, () => 0.4);
      if (state.pose.mode === 'flight' || state.pose.mode === 'land') {
        sawFlight = true;
        points.push({ x: state.pose.x, y: state.pose.y });
        maxBank = Math.max(maxBank, Math.abs(state.pose.bank));
      }
      if (sawFlight && state.pose.mode === 'perch') break;
    }
    expect(sawFlight).toBe(true);
    expect(state.pose.mode).toBe('perch');
    expect(points.length).toBeGreaterThan(60);
    // Curved: the path deviates from the straight start-end line.
    const a = points[0];
    const b = points[points.length - 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const deviation = Math.max(...points.map((point) =>
      Math.abs((point.x - a.x) * dy - (point.y - a.y) * dx) / length));
    expect(deviation).toBeGreaterThan(8);
    expect(maxBank).toBeGreaterThan(2);
  });
});

describe('shedding roses', () => {
  it('ambient shedding falls slowly and stays bounded, edit roses clear in about a second', () => {
    const scene = generateBloomScene('ABDUL SABOOR', 20261216);
    const heads = scene.plants.flatMap((plant) => [
      ...(plant.flower ? [plant.flower] : []),
      ...plant.extraHeads,
    ]);
    expect(heads.length).toBeGreaterThanOrEqual(16);
    expect(heads.length).toBeLessThanOrEqual(22);
    const rose = makeFallingRose(heads[0], 100, -160, () => 0.5);
    expect(rose.fallSpeed).toBeGreaterThanOrEqual(5);
    expect(rose.fallSpeed).toBeLessThanOrEqual(10);
    expect(rose.kind).toBe('ambient');
    expect(rose.lifeSeconds).toBeGreaterThanOrEqual(9);
    expect(rose.lifeSeconds).toBeLessThanOrEqual(15);
    let roses = [rose];
    for (let i = 0; i < 50; i += 1) roses = stepFallingRoses(roses, 0.1);
    expect(roses).toHaveLength(1);
    expect(roses[0].y).toBeGreaterThan(-160 + 20);
    expect(roses[0].y).toBeLessThan(-160 + 55);
    expect(fallingOpacity(roses[0])).toBeGreaterThan(0.8);
    for (let i = 0; i < 200 && roses.length > 0; i += 1) {
      roses = stepFallingRoses(roses, 0.1);
    }
    expect(roses).toHaveLength(0);
    const edit = makeFallingRose(heads[0], 100, -160, () => 0.5, undefined, 'edit');
    expect(edit.lifeSeconds).toBeGreaterThanOrEqual(0.9);
    expect(edit.lifeSeconds).toBeLessThanOrEqual(1.2);
    let editRoses = [edit];
    for (let i = 0; i < 13; i += 1) editRoses = stepFallingRoses(editRoses, 0.1);
    expect(editRoses).toHaveLength(0);
  });
});
