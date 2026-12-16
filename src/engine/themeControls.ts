/**
 * Motion-only world controls.
 *
 * Pink's direction for v48 is explicit: Tune changes how each
 * world moves, never flower density, sizes, leaves, vine weight,
 * planet size, orbit reach, constellation ink, star count or
 * nebula strength. Those visual choices stay authored constants
 * in the scene generators and renderers.
 */
export interface BloomControls {
  growthSpeed: number;
  bloomPop: number;
  sway: number;
  butterflyFlight: number;
  shed: number;
  pruneMotion: number;
  ambient: number;
  tapBloom: number;
  visitorCall: number;
}

export interface CosmicControls {
  orbitSpeed: number;
  drift: number;
  twinkle: number;
  cometSpeed: number;
  gravitySpring: number;
  birthSpeed: number;
  collapseSpeed: number;
  nebulaDrift: number;
  tapPulse: number;
  visitorCall: number;
}

export interface ThemeControls {
  bloom: BloomControls;
  cosmic: CosmicControls;
}

export const DEFAULT_BLOOM_CONTROLS: BloomControls = {
  growthSpeed: 100,
  bloomPop: 100,
  sway: 100,
  butterflyFlight: 100,
  shed: 50,
  pruneMotion: 100,
  ambient: 50,
  tapBloom: 100,
  visitorCall: 100,
};

export const DEFAULT_COSMIC_CONTROLS: CosmicControls = {
  orbitSpeed: 100,
  drift: 100,
  twinkle: 100,
  cometSpeed: 100,
  gravitySpring: 100,
  birthSpeed: 100,
  collapseSpeed: 100,
  nebulaDrift: 100,
  tapPulse: 100,
  visitorCall: 100,
};

export const DEFAULT_THEME_CONTROLS: ThemeControls = {
  bloom: DEFAULT_BLOOM_CONTROLS,
  cosmic: DEFAULT_COSMIC_CONTROLS,
};

export type BloomMotionPresetId = 'still-garden' | 'living-garden' | 'playful-garden';
export type CosmicMotionPresetId = 'still-system' | 'orbital-system' | 'eventful-system';

export interface MotionPreset<Id extends string, Controls> {
  id: Id;
  label: string;
  help: string;
  controls: Controls;
}

/** One-tap motion language per world. Presets only move the
 * existing motion sliders; they never change authored artwork. */
export const BLOOM_MOTION_PRESETS: MotionPreset<BloomMotionPresetId, BloomControls>[] = [
  {
    id: 'still-garden',
    label: 'Still garden',
    help: 'Slow growth, quiet sway, rare visitors',
    controls: {
      growthSpeed: 70, bloomPop: 55, sway: 25, butterflyFlight: 55,
      shed: 0, pruneMotion: 75, ambient: 0, tapBloom: 70, visitorCall: 0,
    },
  },
  {
    id: 'living-garden',
    label: 'Living garden',
    help: 'Balanced growth, sway and garden life',
    controls: { ...DEFAULT_BLOOM_CONTROLS },
  },
  {
    id: 'playful-garden',
    label: 'Playful garden',
    help: 'Quick blooms, lively visitors and taps',
    controls: {
      growthSpeed: 145, bloomPop: 150, sway: 140, butterflyFlight: 155,
      shed: 85, pruneMotion: 135, ambient: 80, tapBloom: 160, visitorCall: 165,
    },
  },
];

export const COSMIC_MOTION_PRESETS: MotionPreset<CosmicMotionPresetId, CosmicControls>[] = [
  {
    id: 'still-system',
    label: 'Still system',
    help: 'Slow orbits, soft twinkle, rare comets',
    controls: {
      orbitSpeed: 35, drift: 30, twinkle: 45, cometSpeed: 55,
      gravitySpring: 70, birthSpeed: 70, collapseSpeed: 75,
      nebulaDrift: 25, tapPulse: 65, visitorCall: 0,
    },
  },
  {
    id: 'orbital-system',
    label: 'Orbital system',
    help: 'Balanced orbits, drift and events',
    controls: { ...DEFAULT_COSMIC_CONTROLS },
  },
  {
    id: 'eventful-system',
    label: 'Eventful system',
    help: 'Fast births, bright twinkle, frequent comets',
    controls: {
      orbitSpeed: 150, drift: 135, twinkle: 160, cometSpeed: 155,
      gravitySpring: 150, birthSpeed: 145, collapseSpeed: 140,
      nebulaDrift: 130, tapPulse: 160, visitorCall: 170,
    },
  },
];

export function activeBloomMotionPreset(
  controls: BloomControls,
): BloomMotionPresetId | 'custom' {
  const current = JSON.stringify(clampBloomControls(controls));
  return BLOOM_MOTION_PRESETS.find(
    (preset) => JSON.stringify(preset.controls) === current,
  )?.id ?? 'custom';
}

export function activeCosmicMotionPreset(
  controls: CosmicControls,
): CosmicMotionPresetId | 'custom' {
  const current = JSON.stringify(clampCosmicControls(controls));
  return COSMIC_MOTION_PRESETS.find(
    (preset) => JSON.stringify(preset.controls) === current,
  )?.id ?? 'custom';
}

export function applyBloomMotionPreset(
  controls: ThemeControls,
  presetId: BloomMotionPresetId,
): ThemeControls {
  const preset = BLOOM_MOTION_PRESETS.find((item) => item.id === presetId)
    ?? BLOOM_MOTION_PRESETS[1];
  return { bloom: { ...preset.controls }, cosmic: { ...controls.cosmic } };
}

export function applyCosmicMotionPreset(
  controls: ThemeControls,
  presetId: CosmicMotionPresetId,
): ThemeControls {
  const preset = COSMIC_MOTION_PRESETS.find((item) => item.id === presetId)
    ?? COSMIC_MOTION_PRESETS[1];
  return { bloom: { ...controls.bloom }, cosmic: { ...preset.controls } };
}

export interface ThemeControlSpec<K extends string> {
  key: K;
  label: string;
  help: string;
  min: number;
  max: number;
  step: number;
  group: string;
}

export const BLOOM_CONTROL_SPECS: ThemeControlSpec<keyof BloomControls>[] = [
  { key: 'growthSpeed', label: 'Growth speed', help: 'Stems, leaves and roses opening', min: 25, max: 200, step: 5, group: 'Motion' },
  { key: 'bloomPop', label: 'Bloom pop', help: 'Overshoot and drops when a rose opens or leaves', min: 0, max: 200, step: 5, group: 'Motion' },
  { key: 'sway', label: 'Garden sway', help: 'Idle breathing around each stem base', min: 0, max: 200, step: 5, group: 'Motion' },
  { key: 'butterflyFlight', label: 'Butterfly flight', help: 'Flight, hops, pair play and wingbeat pace', min: 0, max: 200, step: 5, group: 'Life' },
  { key: 'visitorCall', label: 'Visitor call', help: 'How readily a second butterfly visits or answers a tap', min: 0, max: 200, step: 5, group: 'Life' },
  { key: 'shed', label: 'Petal shed', help: 'How often a rose pops drops off', min: 0, max: 100, step: 5, group: 'Life' },
  { key: 'ambient', label: 'Ambient bloom', help: 'Slow idle swell, hold and settle cycle', min: 0, max: 100, step: 5, group: 'Life' },
  { key: 'tapBloom', label: 'Tap bloom', help: 'Rose pop and drops when you tap a flower', min: 0, max: 200, step: 5, group: 'Touch' },
  { key: 'pruneMotion', label: 'Prune motion', help: 'Snip, un-grow and falling flower pace', min: 25, max: 200, step: 5, group: 'Touch' },
];

export const COSMIC_CONTROL_SPECS: ThemeControlSpec<keyof CosmicControls>[] = [
  { key: 'orbitSpeed', label: 'Orbit speed', help: 'Moons circling their planets', min: 0, max: 200, step: 5, group: 'Motion' },
  { key: 'drift', label: 'System drift', help: 'Planets floating around their anchors', min: 0, max: 200, step: 5, group: 'Motion' },
  { key: 'twinkle', label: 'Star twinkle', help: 'Sparkle pulse across the chart and sky', min: 0, max: 200, step: 5, group: 'Motion' },
  { key: 'nebulaDrift', label: 'Nebula drift', help: 'Milky Way and aurora movement', min: 0, max: 200, step: 5, group: 'Motion' },
  { key: 'birthSpeed', label: 'Birth speed', help: 'Orbits drawing and planets popping in', min: 25, max: 200, step: 5, group: 'Events' },
  { key: 'collapseSpeed', label: 'Collapse speed', help: 'Backspace shrink and stardust burst', min: 25, max: 200, step: 5, group: 'Events' },
  { key: 'cometSpeed', label: 'Comet speed', help: 'Visitor crossing pace and return rhythm', min: 0, max: 200, step: 5, group: 'Events' },
  { key: 'visitorCall', label: 'Visitor call', help: 'How readily the comet returns or answers a tap', min: 0, max: 200, step: 5, group: 'Events' },
  { key: 'tapPulse', label: 'Tap pulse', help: 'Planet pulse and orbit ripple when you tap a body', min: 0, max: 200, step: 5, group: 'Touch' },
  { key: 'gravitySpring', label: 'Gravity spring', help: 'How eagerly systems spring back after drag', min: 25, max: 200, step: 5, group: 'Touch' },
];

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? Math.round(Math.min(max, Math.max(min, number))) : fallback;
};

export function clampBloomControls(value: Partial<BloomControls> = {}): BloomControls {
  return {
    growthSpeed: clamp(value.growthSpeed, 25, 200, DEFAULT_BLOOM_CONTROLS.growthSpeed),
    bloomPop: clamp(value.bloomPop, 0, 200, DEFAULT_BLOOM_CONTROLS.bloomPop),
    sway: clamp(value.sway, 0, 200, DEFAULT_BLOOM_CONTROLS.sway),
    butterflyFlight: clamp(value.butterflyFlight, 0, 200, DEFAULT_BLOOM_CONTROLS.butterflyFlight),
    shed: clamp(value.shed, 0, 100, DEFAULT_BLOOM_CONTROLS.shed),
    pruneMotion: clamp(value.pruneMotion, 25, 200, DEFAULT_BLOOM_CONTROLS.pruneMotion),
    ambient: clamp(value.ambient, 0, 100, DEFAULT_BLOOM_CONTROLS.ambient),
    tapBloom: clamp(value.tapBloom, 0, 200, DEFAULT_BLOOM_CONTROLS.tapBloom),
    visitorCall: clamp(value.visitorCall, 0, 200, DEFAULT_BLOOM_CONTROLS.visitorCall),
  };
}

export function clampCosmicControls(value: Partial<CosmicControls> = {}): CosmicControls {
  return {
    orbitSpeed: clamp(value.orbitSpeed, 0, 200, DEFAULT_COSMIC_CONTROLS.orbitSpeed),
    drift: clamp(value.drift, 0, 200, DEFAULT_COSMIC_CONTROLS.drift),
    twinkle: clamp(value.twinkle, 0, 200, DEFAULT_COSMIC_CONTROLS.twinkle),
    cometSpeed: clamp(value.cometSpeed, 0, 200, DEFAULT_COSMIC_CONTROLS.cometSpeed),
    gravitySpring: clamp(value.gravitySpring, 25, 200, DEFAULT_COSMIC_CONTROLS.gravitySpring),
    birthSpeed: clamp(value.birthSpeed, 25, 200, DEFAULT_COSMIC_CONTROLS.birthSpeed),
    collapseSpeed: clamp(value.collapseSpeed, 25, 200, DEFAULT_COSMIC_CONTROLS.collapseSpeed),
    nebulaDrift: clamp(value.nebulaDrift, 0, 200, DEFAULT_COSMIC_CONTROLS.nebulaDrift),
    tapPulse: clamp(value.tapPulse, 0, 200, DEFAULT_COSMIC_CONTROLS.tapPulse),
    visitorCall: clamp(value.visitorCall, 0, 200, DEFAULT_COSMIC_CONTROLS.visitorCall),
  };
}

export function clampThemeControls(
  value: { bloom?: Partial<BloomControls>; cosmic?: Partial<CosmicControls> } = {},
): ThemeControls {
  return {
    bloom: clampBloomControls(value.bloom),
    cosmic: clampCosmicControls(value.cosmic),
  };
}

export function cloneThemeControls(value: ThemeControls): ThemeControls {
  return { bloom: { ...value.bloom }, cosmic: { ...value.cosmic } };
}

export function isDefaultBloomControls(value: BloomControls): boolean {
  return JSON.stringify(clampBloomControls(value)) === JSON.stringify(DEFAULT_BLOOM_CONTROLS);
}

export function isDefaultCosmicControls(value: CosmicControls): boolean {
  return JSON.stringify(clampCosmicControls(value)) === JSON.stringify(DEFAULT_COSMIC_CONTROLS);
}

const bloomValues = (value: BloomControls) => [
  value.growthSpeed, value.bloomPop, value.sway, value.butterflyFlight,
  value.shed, value.pruneMotion, value.ambient,
  value.tapBloom, value.visitorCall,
];

const cosmicValues = (value: CosmicControls) => [
  value.orbitSpeed, value.drift, value.twinkle, value.cometSpeed,
  value.gravitySpring, value.birthSpeed, value.collapseSpeed, value.nebulaDrift,
  value.tapPulse, value.visitorCall,
];

/**
 * Compact motion state in `bmo` and `cmo`. Defaults stay
 * unmarked. Writing a link also drops the v47 visual params
 * `bc` and `cc`, so a migrated link cannot revive controls
 * Pink removed.
 */
export function applyThemeControlsUrl(url: string, controls: ThemeControls): string {
  const next = new URL(url);
  next.searchParams.delete('bc');
  next.searchParams.delete('cc');
  if (isDefaultBloomControls(controls.bloom)) next.searchParams.delete('bmo');
  else next.searchParams.set('bmo', bloomValues(clampBloomControls(controls.bloom)).join('.'));
  if (isDefaultCosmicControls(controls.cosmic)) next.searchParams.delete('cmo');
  else next.searchParams.set('cmo', cosmicValues(clampCosmicControls(controls.cosmic)).join('.'));
  return next.toString();
}

function parseValues(raw: string | null, count: number): number[] | null {
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== count || parts.some((part) => !/^\d{1,3}$/.test(part))) return null;
  return parts.map(Number);
}

/**
 * Legacy v47 migration:
 * - Bloom `bc=density.bloomSize.vine.leaves.butterfly.prune.shed`
 *   keeps only butterfly on/off and shed frequency. Density,
 *   size, vine, leaves and prune reach are visual and ignored.
 * - Cosmic `cc=planetSize.orbit.constellation.stars.nebula.gravity.comet`
 *   keeps only comet pace, rescaled from the old 0 to 100 range
 *   to comet speed 0 to 200. Every visual field is ignored.
 * New motion params win when both generations are present.
 */
export function parseThemeControls(search: string): ThemeControls {
  const params = new URLSearchParams(search);
  // v49 appends tap and visitor-call values after the v48
  // fields, so v48 links keep every value they already carried.
  const bloomMotion = parseValues(params.get('bmo'), 9)
    ?? parseValues(params.get('bmo'), 7);
  const cosmicMotion = parseValues(params.get('cmo'), 10)
    ?? parseValues(params.get('cmo'), 8);
  const legacyBloom = parseValues(params.get('bc'), 7);
  const legacyCosmic = parseValues(params.get('cc'), 7);

  const bloom: Partial<BloomControls> = bloomMotion ? {
    growthSpeed: bloomMotion[0],
    bloomPop: bloomMotion[1],
    sway: bloomMotion[2],
    butterflyFlight: bloomMotion[3],
    shed: bloomMotion[4],
    pruneMotion: bloomMotion[5],
    ambient: bloomMotion[6],
    tapBloom: bloomMotion[7],
    visitorCall: bloomMotion[8],
  } : legacyBloom ? {
    butterflyFlight: legacyBloom[4] === 0 ? 0 : DEFAULT_BLOOM_CONTROLS.butterflyFlight,
    shed: legacyBloom[6],
  } : {};

  const cosmic: Partial<CosmicControls> = cosmicMotion ? {
    orbitSpeed: cosmicMotion[0],
    drift: cosmicMotion[1],
    twinkle: cosmicMotion[2],
    cometSpeed: cosmicMotion[3],
    gravitySpring: cosmicMotion[4],
    birthSpeed: cosmicMotion[5],
    collapseSpeed: cosmicMotion[6],
    nebulaDrift: cosmicMotion[7],
    tapPulse: cosmicMotion[8],
    visitorCall: cosmicMotion[9],
  } : legacyCosmic ? {
    cometSpeed: legacyCosmic[6] * 2,
  } : {};

  return clampThemeControls({ bloom, cosmic });
}

const OFF_KEYS = new Set([
  'bloomPop', 'sway', 'butterflyFlight', 'shed', 'ambient',
  'orbitSpeed', 'drift', 'twinkle', 'cometSpeed', 'nebulaDrift',
  'tapBloom', 'tapPulse', 'visitorCall',
]);

export function controlValueLabel(value: number, key: string): string {
  if (value === 0 && OFF_KEYS.has(key)) return 'off';
  return `${value}%`;
}

/** Duration for a speed percentage. Zero is handled by callers
 * that can switch an infinite animation off entirely. */
export function motionDuration(baseMs: number, speedPercent: number): number {
  return Math.round(baseMs * 100 / Math.max(1, speedPercent));
}

export function motionDelay(baseMs: number, speedPercent: number): number {
  return Math.round(baseMs * 100 / Math.max(1, speedPercent));
}
