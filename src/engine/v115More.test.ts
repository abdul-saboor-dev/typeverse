import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AutumnScene } from '../components/AutumnScene';
import {
  ambientSquirrelAt, autumnGrowthIds, fallingLeafPose,
  generateAutumnScene, squirrelPlan, squirrelPoseAt,
} from './autumn';
import { POSTER_MOTION_COPY, posterElementMotion, posterVisitorPose } from './posterMotion';
import { POSTER_PRESETS } from './poster';
import { parseSlugPath, slugPathForState } from './slugs';
import { WORLD_TYPEFACES, signatureTypeface, typefaceForWorldSwitch } from './typefaces';
import { decodeSharedState, encodeSharedState } from './urlState';
import { WORLD_LABELS, WORLD_ORDER, hintForWorldStyle, isWorldId } from './world';
import {
  BACKGROUNDS, WORLD_PALETTES, backgroundForWorldSwitch,
  relativeLuminance, signatureBackground, themedForest,
} from '../themes/backgrounds';
import { QUALITY_PROFILES } from './quality';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };

function autumnMarkup(
  backgroundMode: 'minimal' | 'themed',
  palette: keyof typeof BACKGROUNDS = 'maple-dusk',
): string {
  return renderToStaticMarkup(createElement(AutumnScene, {
    ghosts: [],
    scene: generateAutumnScene('Abdul Rasheed Talal', 20261220),
    theme: BACKGROUNDS[palette],
    stillIds: new Set<string>(),
    displayText: 'Abdul Rasheed Talal',
    viewBox: { x: 0, y: 0, width: 1280, height: 800 },
    fit,
    exportFit: fit,
    caretStill: true,
    hideCaret: true,
    backgroundMode,
    quality: QUALITY_PROFILES.high,
    ambient: true,
    visitor: true,
    visitorKey: 1,
  }));
}

describe('v115 Autumn third world', () => {
  it('joins Bloom and Cosmic with its own hint and slug', () => {
    expect(WORLD_ORDER).toEqual(['bloom', 'cosmic', 'autumn']);
    expect(WORLD_LABELS.autumn).toBe('Autumn');
    expect(isWorldId('autumn')).toBe(true);
    expect(hintForWorldStyle('autumn', 'crayon')).toContain('fall');
    expect(parseSlugPath('/autumn').world).toBe('autumn');
    expect(parseSlugPath('/autumn/amber/poster/visitor').paletteToken).toBe('amber');
    expect(slugPathForState({
      world: 'autumn', background: 'maple-dusk', backgroundChosen: false,
      backgroundMode: 'themed', typeface: 'fraunces', typefaceChosen: false,
      mode: 'type', posterPreset: 'breathe',
    })).toBe('/autumn');
    const url = encodeSharedState(
      { text: 'leaves', background: 'amber', seed: 9, world: 'autumn' },
      'https://example.com/typeverse',
    );
    expect(new URL(url).pathname).toBe('/autumn/amber');
    expect(decodeSharedState(url).world).toBe('autumn');
    expect(decodeSharedState('?w=autumn&t=leaves').world).toBe('autumn');
    expect(decodeSharedState('/ember?t=leaves').world).toBe('cosmic');
  });

  it('carries eight AA palettes, Maple Dusk signature, forest themed', () => {
    expect(WORLD_PALETTES.autumn).toEqual([
      'maple-dusk', 'amber', 'cider', 'chestnut',
      'ochre', 'russet', 'harvest', 'fog',
    ]);
    expect(signatureBackground('autumn')).toBe('maple-dusk');
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)]
        .sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    for (const id of WORLD_PALETTES.autumn) {
      const theme = BACKGROUNDS[id];
      expect(contrast(theme.text, theme.page), id).toBeGreaterThanOrEqual(4.5);
      const forest = themedForest(theme);
      expect(contrast(theme.text, forest.deep), `${id} forest`)
        .toBeGreaterThanOrEqual(4.5);
    }
    // No shared palette with Autumn: switches land on signature.
    expect(backgroundForWorldSwitch('orchid', 'autumn', true)).toBe('maple-dusk');
    expect(backgroundForWorldSwitch('amber', 'bloom', true)).toBe('rose-noir');
    expect(backgroundForWorldSwitch('orchid', 'cosmic', true)).toBe('orchid');
  });

  it('has its own font palette, Fraunces signature, shared faces kept', () => {
    expect(WORLD_TYPEFACES.autumn).toEqual([
      'fraunces', 'playfair', 'cormorant', 'spectral', 'libre-caslon',
    ]);
    expect(signatureTypeface('autumn')).toBe('fraunces');
    expect(typefaceForWorldSwitch('cormorant', 'autumn', true)).toBe('cormorant');
    expect(typefaceForWorldSwitch('outfit', 'autumn', true)).toBe('fraunces');
    expect(typefaceForWorldSwitch('playfair', 'autumn', false)).toBe('fraunces');
  });

  it('grows clusters per letter, space gap, append stable, all kinds', () => {
    const scene = generateAutumnScene('Abdul Rasheed Talal', 20261220);
    expect(scene.clusters).toHaveLength('AbdulRasheedTalal'.length);
    expect(autumnGrowthIds(scene)[0]).toContain('autumn-20261220-0-A');
    const kinds = new Set(scene.clusters.flatMap((c) => c.leaves.map((l) => l.kind)));
    expect(kinds).toEqual(new Set(['maple', 'oak', 'birch']));
    const tones = new Set(scene.clusters.flatMap((c) => c.leaves.map((l) => l.tone)));
    expect(tones.size).toBe(5);
    const layers = new Set(scene.clusters.flatMap((c) => c.leaves.map((l) => l.layer)));
    expect(layers).toEqual(new Set(['back', 'front']));
    const props = scene.clusters.flatMap((c) => c.props.map((p) => p.kind));
    expect(new Set(props)).toEqual(new Set(['acorn', 'pinecone', 'mushroom']));
    expect(props.length).toBeLessThan(scene.clusters.length);
    const leafYs = scene.clusters.flatMap((c) => c.leaves.map((l) => l.y));
    expect(Math.min(...leafYs)).toBeLessThan(-80);
    expect(Math.max(...leafYs)).toBeGreaterThan(40);
    for (const cluster of scene.clusters) {
      expect(cluster.branchPaths.length).toBeGreaterThanOrEqual(2);
      expect(cluster.leaves.length).toBeGreaterThanOrEqual(5);
    }
    const grown = generateAutumnScene('Abdul Rasheed Talal!', 20261220);
    expect(grown.clusters.slice(0, scene.clusters.length).map((c) => c.id))
      .toEqual(scene.clusters.map((c) => c.id));
    const long = generateAutumnScene('a'.repeat(48), 7);
    expect(long.clusters).toHaveLength(48);
    expect(long.falling.length).toBeLessThanOrEqual(26);
  });

  it('falls constantly, varied every leaf, gust pushes sideways', () => {
    const scene = generateAutumnScene('Abdul Rasheed Talal', 20261220);
    expect(scene.falling.length).toBeGreaterThan(8);
    const durations = new Set(scene.falling.map((leaf) => leaf.duration.toFixed(2)));
    expect(durations.size).toBeGreaterThan(scene.falling.length - 3);
    for (const leaf of scene.falling) {
      expect(leaf.duration).toBeGreaterThanOrEqual(7);
      expect(leaf.duration).toBeLessThanOrEqual(15);
    }
    const leaf = scene.falling[0];
    const early = fallingLeafPose(leaf, leaf.duration * (0.1 - leaf.offset));
    const late = fallingLeafPose(leaf, leaf.duration * (0.7 - leaf.offset));
    expect(late.y).toBeGreaterThan(early.y);
    expect(Math.abs(late.rotation - early.rotation)).toBeGreaterThan(20);
    const calm = fallingLeafPose(leaf, leaf.duration * (0.45 - leaf.offset));
    const gusted = fallingLeafPose(leaf, leaf.duration * (0.45 - leaf.offset), 1);
    expect(gusted.x).toBeGreaterThan(calm.x + 40);
  });

  it('squirrel scampers in, sits, exits fully, varied per summon', () => {
    const plans = [1, 2, 3, 4, 5].map((key) => squirrelPlan(`summon-${key}`));
    expect(new Set(plans.map((plan) => plan.seed)).size).toBe(5);
    for (const plan of plans) {
      const start = squirrelPoseAt(plan, 0);
      const end = squirrelPoseAt(plan, 1);
      expect(Math.abs(start.x - 0.5)).toBeGreaterThan(0.6);
      expect(Math.abs(end.x - 0.5)).toBeGreaterThan(0.6);
      expect(start.opacity).toBe(1);
      const mid = squirrelPoseAt(plan, plan.pauseAt);
      expect(mid.sitting).toBeGreaterThan(0.5);
    }
    expect(ambientSquirrelAt(1)).not.toBeNull();
    expect(ambientSquirrelAt(100)).toBeNull();
  });

  it('poster motions fall per element and loop seamlessly', () => {
    expect(POSTER_MOTION_COPY.autumn.breathe.label).toBe('Leaf fall');
    expect(POSTER_MOTION_COPY.autumn.visitor.label).toBe('Squirrel visit');
    for (const preset of POSTER_PRESETS) {
      const start = posterElementMotion('autumn', preset.id, 0, 3, 12);
      const end = posterElementMotion('autumn', preset.id, 1, 3, 12);
      expect(end.translateX, preset.id).toBeCloseTo(start.translateX, 5);
      expect(end.translateY, preset.id).toBeCloseTo(start.translateY, 5);
      expect(end.rotateDeg, preset.id).toBeCloseTo(start.rotateDeg, 5);
      const mid = posterElementMotion('autumn', preset.id, 0.5, 3, 12);
      const travel = Math.abs(mid.translateY - start.translateY) + Math.abs(mid.translateX - start.translateX);
      expect(travel, preset.id).toBeGreaterThan(2);
    }
    const visitorStart = posterVisitorPose('autumn', 0);
    const visitorEnd = posterVisitorPose('autumn', 1);
    expect(Math.abs(visitorStart.x - 0.5)).toBeGreaterThan(0.6);
    expect(Math.abs(visitorEnd.x - 0.5)).toBeGreaterThan(0.6);
  });

  it('renders leaves, props, forest and squirrel; minimal stays flat', () => {
    const themed = autumnMarkup('themed');
    expect(themed).toContain('data-autumn-forest="true"');
    for (const kind of ['maple', 'oak', 'birch']) {
      expect(themed).toContain(`data-leaf-kind="${kind}"`);
    }
    for (const prop of ['acorn', 'pinecone', 'mushroom']) {
      expect(themed).toContain(`data-prop="${prop}"`);
    }
    expect(themed).toContain('data-squirrel="true"');
    expect(themed).toContain('data-falling-leaf');
    const minimal = autumnMarkup('minimal');
    expect(minimal).toContain('data-background-mode="minimal"');
    expect(minimal).not.toContain('data-autumn-forest');
    expect(themed.length).toBeGreaterThan(minimal.length);
    for (const id of WORLD_PALETTES.autumn) {
      expect(autumnMarkup('themed', id), id).toContain('data-autumn-forest="true"');
    }
  });

  it('wires gust cursor, no scissors, slug hosting and v115 worker', () => {
    const app = read('../App.tsx');
    expect(app).toContain('gustActive');
    expect(app).toContain("changeWorld('autumn')");
    expect(app).toContain('Alt+A');
    const css = read('../styles.css');
    expect(css).toContain('.stage[data-world="autumn"]');
    expect(css).toContain('autumn-leaf-crumble');
    expect(css).toContain('autumn-mist-drift');
    expect(read('../../vercel.json')).toContain('bloom|cosmic|autumn');
    expect(read('../../public/sitemap.xml')).toContain('/autumn/maple-dusk');
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v115'");
    const poster = read('../components/Poster.tsx');
    expect(poster).toContain('AutumnScene');
    expect(poster).toContain('Squirrel visitor called');
    const exporter = read('../components/ExportPanel.tsx');
    expect(exporter).toContain('AutumnScene');
    for (const source of [app, css, poster, exporter]) {
      expect(source).not.toMatch(/[—–]/);
    }
  });
});
