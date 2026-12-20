import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateBloomScene } from './scene';
import { generateCosmicScene, SOLAR_SEQUENCE, solarBodyForOrdinal, revolvePoint, revolvePeriod } from './cosmic';
import { decodeSharedState, encodeSharedState, sanitiseText, normaliseTextInput, MAX_TEXT_LENGTH } from './urlState';
import { parseSlugPath, slugPathForState } from './slugs';
import { viewportFit } from './viewport';
import { frameStats, loopCanvasSize, QUALITY_PROFILES, thinParticles, stillPngScale } from './quality';
import { astronautPlan, astronautPoseAt, ambientAstronautAt } from './astronaut';
import { graphemeLength, removeLastGrapheme, paragraphDirection } from './textUnits';
import { initialButterflyDuo, stepButterflyDuo, duoPoses, summonButterflyVisitor } from './life';
import { resolvePaletteForWorld } from '../themes/backgrounds';
import { shootingStarSchedule, shootingStarPose } from './shootingStars';
import { BACKGROUNDS, WORLD_PALETTES, relativeLuminance, themedGarden, themedSky } from '../themes/backgrounds';
import { WORLD_TYPEFACES } from './typefaces';
import { POSTER_PRESETS, posterFrame } from './poster';
import { posterElementMotion, posterVisitorPose } from './posterMotion';

const finite = (v: unknown) => {
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(finite);
  if (v && typeof v === 'object') return Object.values(v).every(finite);
  return true;
};

describe('v119 deep audit', () => {
  it('scenes finite for nasty text', () => {
    const texts = ['', ' ', 'a', 'Hello World', 'x'.repeat(48), 'word '.repeat(12),
      'مرحبا بالعالم', 'שלום עולם', 'a مرحبا b', '👨‍👩‍👧‍👦 family', 'ééé', 'ＡＢＣ', '123 ٤٥٦',
      'a  b   c', ' Typeverse ', '!!!???', 'Abdul Rasheed Talal'];
    for (const t of texts) for (const seed of [0, 1, 42, 2766495091]) {
      expect(finite(generateBloomScene(t, seed)), `bloom ${t}`).toBe(true);
      expect(finite(generateCosmicScene(t, seed)), `cosmic ${t}`).toBe(true);
    }
  });
  it('solar order and revolve finite', () => {
    expect(SOLAR_SEQUENCE.slice(0, 9)).toEqual(['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune','pluto']);
    for (let i = 0; i < 60; i++) expect(solarBodyForOrdinal(i)).toBeTruthy();
    const s = generateCosmicScene('Typeverse planets', 7);
    for (const sys of s.systems) {
      expect(revolvePeriod(sys)).toBeGreaterThan(5);
      for (const t of [0, 0.25, 0.5, 1, 10, 1000]) expect(finite(revolvePoint(sys, t))).toBe(true);
    }
  });
  it('slug roundtrips all combos', () => {
    for (const world of ['bloom', 'cosmic'] as const)
      for (const background of WORLD_PALETTES[world])
        for (const typeface of WORLD_TYPEFACES[world])
          for (const backgroundMode of ['themed', 'minimal'] as const) {
            const path = slugPathForState({ world, background, backgroundMode, typeface, backgroundChosen: true, typefaceChosen: true } as never);
            const parsed = parseSlugPath(path);
            expect(parsed.world, path).toBe(world);
            expect(parsed.paletteToken, path).toBe(background);
            expect(parsed.typeface, path).toBe(typeface);
          }
  });
  it('shared state roundtrip and garbage', () => {
    const url = encodeSharedState({ world: 'cosmic', background: 'lagoon', backgroundMode: 'minimal', typeface: 'fraunces', text: 'Hi there', seed: 42 } as never, 'https://x.test');
    const back = decodeSharedState(url);
    expect(back.text).toBe('Hi there');
    for (const g of ['', '???', '/banana', '?t=' + 'x'.repeat(500), '/cosmic/%zz', '?seed=-5', '?seed=abc', '/bloom/bloom/bloom']) {
      expect(() => decodeSharedState(g)).not.toThrow();
      expect(() => parseSlugPath(g)).not.toThrow();
    }
    expect(sanitiseText('x'.repeat(200)).length).toBeLessThanOrEqual(MAX_TEXT_LENGTH * 4);
    expect(graphemeLength(sanitiseText('👨‍👩‍👧‍👦'.repeat(60)))).toBeLessThanOrEqual(MAX_TEXT_LENGTH);
    expect(normaliseTextInput('a\nb\tc')).not.toContain('\n');
  });
  it('viewport geometry', () => {
    for (const w of [320, 360, 390, 412, 768, 1024, 1440]) {
      const f = viewportFit({ innerWidth: w, innerHeight: 800, visualWidth: w, visualHeight: 800 });
      expect(f).toEqual({ width: w, height: 800, offsetTop: 0, keyboardOpen: false });
      const k = viewportFit({ innerWidth: w, innerHeight: 800, visualWidth: w, visualHeight: 450 });
      expect(k.keyboardOpen).toBe(true);
      const z = viewportFit({ innerWidth: w, innerHeight: 800, visualWidth: w / 2, visualHeight: 400, visualScale: 2 });
      expect(z.keyboardOpen).toBe(false);
      expect(z.width).toBe(w);
    }
  });
  it('quality math finite', () => {
    for (const p of Object.values(QUALITY_PROFILES)) {
      for (const [w, h] of [[320, 568], [1920, 1080], [1080, 1920], [1, 1], [4000, 4000]]) {
        const s = loopCanvasSize(w, h, p);
        expect(s.width % 2).toBe(0); expect(s.height % 2).toBe(0);
        expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(Math.max(2, p.loopMaxEdge + 2));
        expect(stillPngScale(w, h, p)).toBeGreaterThanOrEqual(1);
      }
      expect(thinParticles([1,2,3], p.particleScale).length).toBeGreaterThan(0);
    }
    expect(frameStats([])).toEqual({ fps: 0, p75Ms: 0, samples: 0 });
    expect(finite(frameStats([16, 17, 100]))).toBe(true);
  });
  it('astronaut finite all seeds', () => {
    for (let seed = 0; seed < 200; seed++) {
      const plan = astronautPlan(seed);
      for (const p of [0, 0.5, 1]) expect(finite(astronautPoseAt(plan, p))).toBe(true);
    }
    for (const t of [0, 96, 100, 1000, 100000]) expect(finite(ambientAstronautAt(t))).toBe(true);
  });
  it('poster motion seams and visitor ends', () => {
    for (const world of ['bloom', 'cosmic'] as const)
      for (const preset of POSTER_PRESETS) {
        for (let ordinal = 0; ordinal < 12; ordinal++) {
          const a = posterElementMotion(world, preset.id, 0, ordinal, 12);
          const b = posterElementMotion(world, preset.id, 1, ordinal, 12);
          expect(finite(a)).toBe(true);
          for (const k of Object.keys(a) as (keyof typeof a)[]) {
            expect(Math.abs((a[k] as number) - (b[k] as number)), `${world} ${preset.id} ${k}`).toBeLessThan(0.001);
          }
        }
        expect(finite(posterFrame(preset.id, 0.5, 1, world))).toBe(true);
      }
    for (const world of ['bloom', 'cosmic'] as const) {
      expect(finite(posterVisitorPose(world, 0))).toBe(true);
      expect(finite(posterVisitorPose(world, 1))).toBe(true);
    }
  });
  it('palettes luminance sane, text units', () => {
    for (const bg of Object.values(BACKGROUNDS)) {
      expect(relativeLuminance(bg.page)).toBeGreaterThanOrEqual(0);
      expect(relativeLuminance(bg.page)).toBeLessThanOrEqual(1);
    }
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    for (const [id, bg] of Object.entries(BACKGROUNDS)) {
      expect(contrast(bg.text, bg.page), id).toBeGreaterThanOrEqual(4.5);
      const garden = themedGarden(bg); const sky = themedSky(bg);
      for (const stop of [garden.deep, garden.horizon, garden.canopy, sky.deep, sky.horizon]) {
        expect(contrast(bg.text, stop), `${id} ${stop}`).toBeGreaterThanOrEqual(3);
      }
    }
    expect(paragraphDirection('مرحبا')).toBe('rtl');
    expect(removeLastGrapheme('ab👨‍👩‍👧‍👦')).toBe('ab');
  });
});

describe('v119 audit regressions', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  it('poster visitor is single instance regardless of wrapped lines', () => {
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('visitor: index === 0');
    expect(poster).not.toContain("{ visitor: true }");
    // Saved loop draws the visitor once per frame on canvas.
    expect(poster.match(/drawVisitor\(context/g)).toHaveLength(1);
    // Astronaut alternation preserved in preview and saved loop.
    expect(poster).toContain('(previewNonce + visitorLoop) * 2 + (Math.abs(seed) % 2)');
    expect(poster).toContain('Math.abs(seed) % 2 === 1');
    // Visitor fully out at both loop ends, opaque crossing.
    const start = posterVisitorPose('cosmic', 0);
    const end = posterVisitorPose('cosmic', 0.999);
    expect(start.x).toBeLessThan(-0.15);
    expect(end.x).toBeGreaterThan(1.15);
    expect(start.presence).toBe(1);
  });
  it('more menu, credit link, seo links, palette label, poster cap', () => {
    const css = read('../styles.css');
    const v119 = css.slice(css.indexOf('v119 deep audit'));
    expect(v119).toContain('.more-menu { left: auto; right: 0; }');
    expect(v119).toContain('42dvh');
    expect(v119).toContain('.export-overlay');
    const app = read('../App.tsx');
    expect(app).toContain("closest('a[href]')");
    expect(app).not.toContain('constellations');
    const index = read('../../index.html');
    expect(index).toContain('aria-hidden="true"');
    expect(index).not.toContain('<a href="/bloom">');
    expect(read('../../public/sw.js')).toContain('typeverse-v121');
  });
});

describe('v119 butterfly never stuck', () => {
  const bounds = { minX: -700, maxX: 700, minY: -520, maxY: 420 };
  const perches = [{ x: -200, y: -180 }, { x: 0, y: -220 }, { x: 220, y: -160 }];
  it('long simulation: every phase ends, wings keep moving', () => {
    for (const seed of [3, 42]) {
      let duo = initialButterflyDuo(perches, bounds, seed);
      let phase = duo.phase; let phaseStart = 0;
      let perchWingMin = 1; let perchWingMax = 0;
      for (let i = 0; i < 30 * 300; i += 1) {
        const t = i / 30;
        if (i === 30 * 90) duo = summonButterflyVisitor(duo, perches, bounds, () => 0.5);
        // Resize and garden-clear shocks mid-flight recover too.
        const liveBounds = i > 30 * 150 && i < 30 * 155
          ? { minX: -320, maxX: 320, minY: -300, maxY: 300 } : bounds;
        const livePerches = i > 30 * 200 && i < 30 * 206 ? [] : perches;
        duo = stepButterflyDuo(duo, livePerches, liveBounds, 1 / 30, t, Math.random);
        if (duo.phase !== phase) {
          expect(t - phaseStart, `${seed} ${phase}`).toBeLessThan(20);
          phase = duo.phase; phaseStart = t;
        }
        for (const pose of duoPoses(duo)) {
          expect(Number.isFinite(pose.x + pose.y + pose.wingOpen)).toBe(true);
          if (pose.mode === 'perch') {
            perchWingMin = Math.min(perchWingMin, pose.wingOpen);
            perchWingMax = Math.max(perchWingMax, pose.wingOpen);
          }
        }
      }
      expect(perchWingMax - perchWingMin).toBeGreaterThan(0.3);
    }
  });
  it('exit watchdog and NaN recovery', () => {
    let duo = initialButterflyDuo(perches, bounds, 5);
    duo.phase = 'visitor-exit';
    duo.visitor.pose = { ...duo.visitor.pose, x: 0, y: -100, mode: 'exit', visible: true };
    duo.visitor.target = { x: bounds.maxX + 110, y: -200 };
    duo.visitor.modeTime = 10;
    duo.visitor.vx = 0; duo.visitor.vy = 0;
    const before = duo.visitor.pose.x;
    duo = stepButterflyDuo(duo, perches, bounds, 1 / 30, 10, () => 0.5);
    expect(duo.visitor.pose.x).toBeGreaterThan(before + 5);
    duo.lonely.pose.x = Number.NaN;
    duo = stepButterflyDuo(duo, perches, bounds, 1 / 30, 11, () => 0.5);
    expect(Number.isFinite(duo.lonely.pose.x)).toBe(true);
    expect(duo.lonely.pose.visible).toBe(true);
  });
});

describe('v119 parallel audit fixes', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  it('decorative cosmic scenes are static, sw precache matches build', () => {
    expect(read('../components/CosmicScene.tsx')).toContain('if (decorative) return undefined;');
    expect(read('../components/CosmicScene.tsx')).toContain('revolveClockRef');
    const sw = read('../../public/sw.js');
    expect(sw).toContain(String.raw`(\.?\/assets\/`);
    expect(sw).toContain('appRoute');
    const builtHtml = '<script src="/assets/index-abc.js"></script><link href="/assets/index-abc.css">';
    const matches = [...builtHtml.matchAll(/(?:src|href)="(\.?\/assets\/[^"]+)"/g)];
    expect(matches.length).toBeGreaterThanOrEqual(2);
  });
  it('autumn palettes migrate, duplicate slugs clear retired flags', () => {
    for (const id of ['maple-dusk','amber','cider','chestnut','ochre','russet','harvest','fog']) {
      expect(resolvePaletteForWorld(id, 'bloom')?.migrated, id).toBe(true);
    }
    expect(parseSlugPath('/ember/bloom')).toMatchObject({ world: 'bloom', retiredWorld: false });
    expect(parseSlugPath('/italiana/fraunces')).toMatchObject({ typeface: 'fraunces', retiredTypeface: false });
  });
  it('shooting stars never triple, never dive into dock', () => {
    for (const tier of ['high','balanced','low'] as const) {
      const events = shootingStarSchedule(104, tier);
      for (const e of events) {
        const overlapping = events.filter((o) => o.start < e.start + e.duration
          && e.start < o.start + o.duration);
        expect(overlapping.length).toBeLessThanOrEqual(2);
        for (const [w,h] of [[1600,500],[390,844],[1440,900]]) {
          const pose = shootingStarPose(e, e.start + e.duration, w, h, tier);
          if (pose) expect(pose.y).toBeLessThanOrEqual(0.86 * h);
        }
      }
    }
  });
  it('butterfly clear and quick regrow does not teleport', () => {
    const bounds = { minX: -700, maxX: 700, minY: -520, maxY: 420 };
    const perches = [{ x: 0, y: -200 }];
    let duo = initialButterflyDuo(perches, bounds, 5);
    duo.lonely.pose = { ...duo.lonely.pose, x: 324, y: -100, mode: 'perch', visible: true };
    duo.phase = 'lonely-perch';
    duo = stepButterflyDuo(duo, [], bounds, 1 / 30, 1, () => 0.5);
    const midX = duo.lonely.pose.x;
    duo = stepButterflyDuo(duo, perches, bounds, 1 / 30, 1.03, () => 0.5);
    expect(Math.abs(duo.lonely.pose.x - midX)).toBeLessThan(60);
  });
});
