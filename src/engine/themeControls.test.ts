import { describe, expect, it } from 'vitest';
import { generateCosmicScene } from './cosmic';
import { exportDuration, exportMotionFrame, exportMotionLabel, exportMotionPace } from './exportPanel';
import {
  initialButterflyDuo, makeFallingRose, stepButterflyDuo, stepFallingRoses,
} from './life';
import { posterFrame, posterMotionPace } from './poster';
import { generateBloomScene } from './scene';
import {
  BLOOM_CONTROL_SPECS, BLOOM_MOTION_PRESETS, COSMIC_CONTROL_SPECS,
  COSMIC_MOTION_PRESETS, DEFAULT_THEME_CONTROLS, activeBloomMotionPreset,
  activeCosmicMotionPreset, applyBloomMotionPreset, applyCosmicMotionPreset,
  applyThemeControlsUrl, clampThemeControls, controlValueLabel,
  motionDelay, motionDuration, parseThemeControls,
} from './themeControls';
import { decodeSharedState, encodeSharedState } from './urlState';

describe('motion-only theme controls', () => {
  it('exposes motion controls and no visual intensity controls', () => {
    expect(BLOOM_CONTROL_SPECS.map((spec) => spec.key)).toEqual([
      'growthSpeed', 'bloomPop', 'sway', 'butterflyFlight', 'visitorCall',
      'shed', 'ambient', 'tapBloom', 'pruneMotion',
    ]);
    expect(COSMIC_CONTROL_SPECS.map((spec) => spec.key)).toEqual([
      'orbitSpeed', 'drift', 'twinkle', 'nebulaDrift',
      'birthSpeed', 'collapseSpeed', 'cometSpeed', 'visitorCall',
      'tapPulse', 'gravitySpring',
    ]);
    const labels = [...BLOOM_CONTROL_SPECS, ...COSMIC_CONTROL_SPECS]
      .map((spec) => `${spec.key} ${spec.label}`.toLowerCase())
      .join(' ');
    for (const removed of [
      'density', 'bloomsize', 'leaves', 'vine', 'planetsize',
      'constellation', 'stars', 'gravity pull', 'prune reach',
    ]) {
      expect(labels).not.toContain(removed);
    }
  });

  it('clamps motion values and labels off states', () => {
    const clamped = clampThemeControls({
      bloom: { growthSpeed: 1, bloomPop: -5, sway: 999, shed: 140, ambient: -1 },
      cosmic: { orbitSpeed: -1, gravitySpring: 999, birthSpeed: 0, cometSpeed: 250 },
    } as never);
    expect(clamped.bloom.growthSpeed).toBe(25);
    expect(clamped.bloom.bloomPop).toBe(0);
    expect(clamped.bloom.sway).toBe(200);
    expect(clamped.bloom.shed).toBe(100);
    expect(clamped.bloom.ambient).toBe(0);
    expect(clamped.cosmic.orbitSpeed).toBe(0);
    expect(clamped.cosmic.gravitySpring).toBe(200);
    expect(clamped.cosmic.birthSpeed).toBe(25);
    expect(clamped.cosmic.cometSpeed).toBe(200);
    expect(controlValueLabel(0, 'butterflyFlight')).toBe('off');
    expect(controlValueLabel(0, 'growthSpeed')).toBe('0%');
    expect(controlValueLabel(0, 'tapBloom')).toBe('off');
    expect(controlValueLabel(0, 'visitorCall')).toBe('off');
    expect(motionDuration(1000, 200)).toBe(500);
    expect(motionDelay(700, 25)).toBe(2800);
  });

  it('keeps defaults unmarked and drops legacy params when writing', () => {
    const plain = applyThemeControlsUrl(
      'https://example.test/typeverse/?p=paper&bc=160.150.160.160.1.160.80&cc=150.160.160.180.160.160.90',
      DEFAULT_THEME_CONTROLS,
    );
    expect(plain).not.toContain('bc=');
    expect(plain).not.toContain('cc=');
    expect(plain).not.toContain('bmo=');
    expect(plain).not.toContain('cmo=');
  });

  it('round-trips bmo and cmo through URLs and share links', () => {
    const custom = {
      bloom: {
        growthSpeed: 150, bloomPop: 25, sway: 0, butterflyFlight: 175,
        shed: 80, pruneMotion: 60, ambient: 90, tapBloom: 160, visitorCall: 25,
      },
      cosmic: {
        orbitSpeed: 40, drift: 0, twinkle: 180, cometSpeed: 25,
        gravitySpring: 160, birthSpeed: 75, collapseSpeed: 190, nebulaDrift: 0, tapPulse: 0, visitorCall: 175,
      },
    };
    const url = applyThemeControlsUrl('https://example.test/typeverse/', custom);
    expect(url).toContain('bmo=150.25.0.175.80.60.90.160.25');
    expect(url).toContain('cmo=40.0.180.25.160.75.190.0.0.175');
    expect(parseThemeControls(new URL(url).search)).toEqual(custom);

    const shared = encodeSharedState({
      text: 'ABDUL SABOOR', background: 'midnight', seed: 42,
      world: 'cosmic', themeControls: custom,
    }, 'https://example.test/typeverse/');
    expect(decodeSharedState(new URL(shared).search).themeControls).toEqual(custom);
  });

  it('keeps v48 motion links working with tap defaults', () => {
    const parsed = parseThemeControls(
      '?bmo=150.25.0.175.80.60.90&cmo=40.0.180.25.160.75.190.0',
    );
    expect(parsed.bloom.ambient).toBe(90);
    expect(parsed.bloom.tapBloom).toBe(100);
    expect(parsed.bloom.visitorCall).toBe(100);
    expect(parsed.cosmic.nebulaDrift).toBe(0);
    expect(parsed.cosmic.tapPulse).toBe(100);
    expect(parsed.cosmic.visitorCall).toBe(100);
  });

  it('migrates legacy bc and cc while ignoring every visual field', () => {
    const migrated = parseThemeControls(
      '?bc=160.150.160.160.0.160.80&cc=150.160.160.180.160.160.35',
    );
    expect(migrated.bloom).toEqual({
      ...DEFAULT_THEME_CONTROLS.bloom,
      butterflyFlight: 0,
      shed: 80,
    });
    expect(migrated.cosmic).toEqual({
      ...DEFAULT_THEME_CONTROLS.cosmic,
      cometSpeed: 70,
    });

    const butterflyOn = parseThemeControls('?bc=0.55.0.0.1.40.0');
    expect(butterflyOn.bloom.butterflyFlight).toBe(100);
    expect(butterflyOn.bloom.shed).toBe(0);
  });

  it('lets new motion params win and falls back safely when invalid', () => {
    const mixed = parseThemeControls(
      '?bc=160.150.160.160.0.160.80&bmo=125.100.100.100.50.100.50'
      + '&cc=150.160.160.180.160.160.0&cmo=100.100.100.150.100.100.100.100',
    );
    expect(mixed.bloom.growthSpeed).toBe(125);
    expect(mixed.bloom.butterflyFlight).toBe(100);
    expect(mixed.bloom.shed).toBe(50);
    expect(mixed.cosmic.cometSpeed).toBe(150);
    expect(parseThemeControls('?bmo=nope&cmo=1.2&bc=x&cc=y'))
      .toEqual(DEFAULT_THEME_CONTROLS);
  });

  it('scene generation stays authored artwork, independent of motion pace', () => {
    expect(generateBloomScene('ABDUL SABOOR', 42))
      .toEqual(generateBloomScene('ABDUL SABOOR', 42));
    expect(generateCosmicScene('ABDUL SABOOR', 42))
      .toEqual(generateCosmicScene('ABDUL SABOOR', 42));
    expect(generateBloomScene('ABDUL SABOOR', 42).butterfly).not.toBeNull();
    expect(generateCosmicScene('ABDUL SABOOR', 42).field.length).toBeGreaterThan(0);
  });

  it('butterfly flight pace scales the duo clock', () => {
    const perches = [{ x: 0, y: -120 }, { x: 180, y: -90 }];
    const bounds = { minX: -600, maxX: 600, minY: -500, maxY: 300 };
    const slow = stepButterflyDuo(
      initialButterflyDuo(perches, bounds, 7), perches, bounds, 0.05, 0, () => 0.5, 50,
    );
    const fast = stepButterflyDuo(
      initialButterflyDuo(perches, bounds, 7), perches, bounds, 0.05, 0, () => 0.5, 200,
    );
    const startX = initialButterflyDuo(perches, bounds, 7).lonely.pose.x;
    expect(fast.phaseTime).toBeCloseTo(slow.phaseTime * 4);
    expect(Math.abs(fast.lonely.pose.x - startX))
      .toBeGreaterThan(Math.abs(slow.lonely.pose.x - startX));
  });

  it('bloom pop and prune motion change falling roses', () => {
    const flower = generateBloomScene('bloom', 42).plants.find((plant) => plant.flower)!.flower!;
    const gentle = makeFallingRose(flower, 0, 0, () => 0.75, undefined, 'edit', 0, 0.25);
    const lively = makeFallingRose(flower, 0, 0, () => 0.75, undefined, 'edit', 2, 2);
    expect(Math.abs(lively.vy)).toBeGreaterThan(Math.abs(gentle.vy));
    expect(stepFallingRoses([lively], 0.05)[0].age)
      .toBeGreaterThan(stepFallingRoses([gentle], 0.05)[0].age);
  });

  it('poster and export loops follow motion controls', () => {
    const controls = {
      bloom: { ...DEFAULT_THEME_CONTROLS.bloom, sway: 0, butterflyFlight: 200 },
      cosmic: { ...DEFAULT_THEME_CONTROLS.cosmic, drift: 50, cometSpeed: 0 },
    };
    expect(posterMotionPace('breathe', 'bloom', controls))
      .toEqual({ durationSeconds: 12, amplitude: 0 });
    expect(posterMotionPace('visitor', 'bloom', controls))
      .toEqual({ durationSeconds: 3.5, amplitude: 2 });
    expect(posterMotionPace('scatter', 'cosmic', controls).amplitude).toBe(0);
    expect(posterFrame('gust', 0.25, 0).skewXDeg).toBeCloseTo(0);
    expect(Math.abs(posterFrame('gust', 0.25, 2).skewXDeg))
      .toBeGreaterThan(Math.abs(posterFrame('gust', 0.25, 1).skewXDeg));

    const pace = exportMotionPace('sway', 'cosmic', controls);
    expect(pace).toEqual({ pacePercent: 50, amplitude: 0.5 });
    expect(exportDuration('sway', 'ABDUL SABOOR', pace.pacePercent)).toBe(6.8);
    expect(exportMotionFrame('sway', 0.25, 0).rotateDeg).toBeCloseTo(0);
  });
});


describe('v50 theme signature animations', () => {
  it('presets are motion-only, distinct and preserve the other world', () => {
    expect(BLOOM_MOTION_PRESETS.map((preset) => preset.label)).toEqual([
      'Still garden', 'Living garden', 'Playful garden',
    ]);
    expect(COSMIC_MOTION_PRESETS.map((preset) => preset.label)).toEqual([
      'Still system', 'Orbital system', 'Eventful system',
    ]);
    const playful = applyBloomMotionPreset(DEFAULT_THEME_CONTROLS, 'playful-garden');
    expect(activeBloomMotionPreset(playful.bloom)).toBe('playful-garden');
    expect(playful.cosmic).toEqual(DEFAULT_THEME_CONTROLS.cosmic);
    expect(activeBloomMotionPreset({ ...playful.bloom, sway: 141 })).toBe('custom');

    const still = applyCosmicMotionPreset(playful, 'still-system');
    expect(activeCosmicMotionPreset(still.cosmic)).toBe('still-system');
    expect(still.bloom).toEqual(playful.bloom);
    expect(still.cosmic.visitorCall).toBe(0);
    expect(activeCosmicMotionPreset(DEFAULT_THEME_CONTROLS.cosmic)).toBe('orbital-system');
  });

  it('poster and export frames use different motion language per theme', () => {
    const bloomPoster = posterFrame('breathe', 0.125, 1, 'bloom');
    const cosmicPoster = posterFrame('breathe', 0.125, 1, 'cosmic');
    expect(cosmicPoster.translateX).not.toBeCloseTo(bloomPoster.translateX);
    expect(posterFrame('reach', 0.4, 1, 'cosmic').scaleY).toBeLessThan(1);
    expect(posterFrame('reach', 0.4, 1, 'bloom').scaleY).toBeGreaterThan(1);
    for (const preset of ['breathe', 'grow-wither', 'typed', 'gust', 'reach', 'scatter', 'visitor'] as const) {
      expect(posterFrame(preset, 0, 1, 'cosmic')).toEqual(posterFrame(preset, 1, 1, 'cosmic'));
    }

    expect(exportMotionLabel('sway', 'bloom')).toBe('Garden sway');
    expect(exportMotionLabel('sway', 'cosmic')).toBe('Orbit drift');
    expect(exportMotionLabel('grow', 'cosmic')).toBe('Birth');
    expect(exportMotionFrame('sway', 0, 1, 'cosmic').translateX).toBe(12);
    expect(exportMotionFrame('grow', 0.5, 1, 'cosmic').rotateDeg)
      .not.toBeCloseTo(exportMotionFrame('grow', 0.5, 1, 'bloom').rotateDeg);
    expect(exportMotionFrame('typed', 0.4, 1, 'cosmic').translateX).toBe(0);
  });
});
