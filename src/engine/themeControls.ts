export interface BloomControls {
  density: number;
  bloomSize: number;
  vine: number;
  leaves: number;
  butterfly: boolean;
  prune: number;
  shed: number;
}

export interface CosmicControls {
  planetSize: number;
  orbit: number;
  constellation: number;
  stars: number;
  nebula: number;
  gravity: number;
  comet: number;
}

export interface ThemeControls {
  bloom: BloomControls;
  cosmic: CosmicControls;
}

export const DEFAULT_BLOOM_CONTROLS: BloomControls = {
  density: 100,
  bloomSize: 100,
  vine: 100,
  leaves: 100,
  butterfly: true,
  prune: 100,
  shed: 50,
};

export const DEFAULT_COSMIC_CONTROLS: CosmicControls = {
  planetSize: 100,
  orbit: 100,
  constellation: 100,
  stars: 100,
  nebula: 100,
  gravity: 100,
  comet: 50,
};

export const DEFAULT_THEME_CONTROLS: ThemeControls = {
  bloom: DEFAULT_BLOOM_CONTROLS,
  cosmic: DEFAULT_COSMIC_CONTROLS,
};

export interface ThemeControlSpec<K extends string> {
  key: K;
  label: string;
  help: string;
  min: number;
  max: number;
  step: number;
  group: string;
}

export const BLOOM_CONTROL_SPECS: ThemeControlSpec<keyof Omit<BloomControls, 'butterfly'>>[] = [
  { key: 'density', label: 'Flower density', help: 'Companion roses and buds', min: 0, max: 160, step: 5, group: 'Shape' },
  { key: 'bloomSize', label: 'Bloom size', help: 'Rose heads, large or delicate', min: 55, max: 150, step: 5, group: 'Shape' },
  { key: 'leaves', label: 'Leaves', help: 'Leaf pairs and blade length', min: 0, max: 160, step: 5, group: 'Shape' },
  { key: 'vine', label: 'Vine strength', help: 'Stem weight and tendril presence', min: 0, max: 160, step: 5, group: 'Shape' },
  { key: 'shed', label: 'Petal shed', help: 'How often a rose pops drops off', min: 0, max: 100, step: 5, group: 'Life' },
  { key: 'prune', label: 'Prune reach', help: 'How close scissors must cross a stem', min: 20, max: 200, step: 10, group: 'Life' },
];

export const COSMIC_CONTROL_SPECS: ThemeControlSpec<keyof CosmicControls>[] = [
  { key: 'planetSize', label: 'Planet size', help: 'Planets, moons and ring scale', min: 55, max: 150, step: 5, group: 'Bodies' },
  { key: 'orbit', label: 'Orbit reach', help: 'Ellipse size and orbit ink', min: 0, max: 160, step: 5, group: 'Bodies' },
  { key: 'constellation', label: 'Constellations', help: 'Links and star nodes between letters', min: 0, max: 160, step: 5, group: 'Bodies' },
  { key: 'stars', label: 'Stars', help: 'Chart stars and sky magnitudes', min: 0, max: 180, step: 5, group: 'Sky' },
  { key: 'nebula', label: 'Nebula', help: 'Gas wash behind systems and sky', min: 0, max: 160, step: 5, group: 'Sky' },
  { key: 'comet', label: 'Comet visits', help: 'Visitor pace and tail length', min: 0, max: 100, step: 5, group: 'Sky' },
  { key: 'gravity', label: 'Gravity pull', help: 'How strongly drag bends the system', min: 0, max: 200, step: 10, group: 'Feel' },
];

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? Math.round(Math.min(max, Math.max(min, number))) : fallback;
};

export function clampBloomControls(value: Partial<BloomControls> = {}): BloomControls {
  return {
    density: clamp(value.density, 0, 160, DEFAULT_BLOOM_CONTROLS.density),
    bloomSize: clamp(value.bloomSize, 55, 150, DEFAULT_BLOOM_CONTROLS.bloomSize),
    vine: clamp(value.vine, 0, 160, DEFAULT_BLOOM_CONTROLS.vine),
    leaves: clamp(value.leaves, 0, 160, DEFAULT_BLOOM_CONTROLS.leaves),
    butterfly: value.butterfly !== false,
    prune: clamp(value.prune, 20, 200, DEFAULT_BLOOM_CONTROLS.prune),
    shed: clamp(value.shed, 0, 100, DEFAULT_BLOOM_CONTROLS.shed),
  };
}

export function clampCosmicControls(value: Partial<CosmicControls> = {}): CosmicControls {
  return {
    planetSize: clamp(value.planetSize, 55, 150, DEFAULT_COSMIC_CONTROLS.planetSize),
    orbit: clamp(value.orbit, 0, 160, DEFAULT_COSMIC_CONTROLS.orbit),
    constellation: clamp(value.constellation, 0, 160, DEFAULT_COSMIC_CONTROLS.constellation),
    stars: clamp(value.stars, 0, 180, DEFAULT_COSMIC_CONTROLS.stars),
    nebula: clamp(value.nebula, 0, 160, DEFAULT_COSMIC_CONTROLS.nebula),
    gravity: clamp(value.gravity, 0, 200, DEFAULT_COSMIC_CONTROLS.gravity),
    comet: clamp(value.comet, 0, 100, DEFAULT_COSMIC_CONTROLS.comet),
  };
}

export function clampThemeControls(value: Partial<ThemeControls> = {}): ThemeControls {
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
  value.density, value.bloomSize, value.vine, value.leaves,
  value.butterfly ? 1 : 0, value.prune, value.shed,
];

const cosmicValues = (value: CosmicControls) => [
  value.planetSize, value.orbit, value.constellation, value.stars,
  value.nebula, value.gravity, value.comet,
];

/** Compact, stable URL state. Defaults stay unmarked so older
 * links keep their exact meaning and ordinary links stay short. */
export function applyThemeControlsUrl(url: string, controls: ThemeControls): string {
  const next = new URL(url);
  if (isDefaultBloomControls(controls.bloom)) next.searchParams.delete('bc');
  else next.searchParams.set('bc', bloomValues(clampBloomControls(controls.bloom)).join('.'));
  if (isDefaultCosmicControls(controls.cosmic)) next.searchParams.delete('cc');
  else next.searchParams.set('cc', cosmicValues(clampCosmicControls(controls.cosmic)).join('.'));
  return next.toString();
}

function parseValues(raw: string | null, count: number): number[] | null {
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== count || parts.some((part) => !/^\d{1,3}$/.test(part))) return null;
  return parts.map(Number);
}

export function parseThemeControls(search: string): ThemeControls {
  const params = new URLSearchParams(search);
  const bloom = parseValues(params.get('bc'), 7);
  const cosmic = parseValues(params.get('cc'), 7);
  return clampThemeControls({
    bloom: bloom ? {
      density: bloom[0], bloomSize: bloom[1], vine: bloom[2], leaves: bloom[3],
      butterfly: bloom[4] !== 0, prune: bloom[5], shed: bloom[6],
    } : undefined,
    cosmic: cosmic ? {
      planetSize: cosmic[0], orbit: cosmic[1], constellation: cosmic[2],
      stars: cosmic[3], nebula: cosmic[4], gravity: cosmic[5], comet: cosmic[6],
    } : undefined,
  });
}

export function controlValueLabel(value: number, key: string): string {
  if ((key === 'shed' || key === 'comet') && value === 0) return 'off';
  return `${value}%`;
}
