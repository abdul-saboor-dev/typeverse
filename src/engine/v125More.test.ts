import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BloomScene } from '../components/BloomScene';
import { generateBloomScene } from './scene';
import { QUALITY_PROFILES, type QualityTier } from './quality';
import { BACKGROUNDS, WORLD_PALETTES } from '../themes/backgrounds';

const fit = { scale: 0.5, tx: 100, ty: 300, condense: 1, capSquash: 1 };
const viewBox = { x: 0, y: 0, width: 1000, height: 600 };

function markup(
  palette: keyof typeof BACKGROUNDS = 'rose-noir',
  tier: QualityTier = 'high',
  text = 'Abdul Saboor',
): string {
  return renderToStaticMarkup(createElement(BloomScene, {
    ghosts: [],
    scene: generateBloomScene(text, 7),
    theme: BACKGROUNDS[palette],
    prunedIds: new Set<string>(),
    stillIds: new Set<string>(),
    displayText: text,
    viewBox,
    fit,
    exportFit: fit,
    caretStill: true,
    ambientPhase: 'idle',
    ambientCycle: 0,
    perchIndex: 0,
    hideCaret: true,
    backgroundMode: 'themed',
    quality: QUALITY_PROFILES[tier],
  }));
}

const count = (html: string, needle: string) => html.split(needle).length - 1;

function pathPoints(html: string, attr: string): { x: number; y: number }[] {
  const d = html.match(new RegExp(`<path ${attr}[^>]* d="([^"]+)"`))?.[1] ?? '';
  const nums = (d.match(/-?[\d.]+/g) ?? []).map(Number);
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
  return pts;
}

const span = (pts: { x: number; y: number }[], axis: 'x' | 'y') =>
  Math.max(...pts.map((p) => p[axis])) - Math.min(...pts.map((p) => p[axis]));

describe('v125 reference flower structure', () => {
  it('heads are flat, 1.25 to 1.45 wider, 5 to 7 shallow scallops, tilted', () => {
    const scene = generateBloomScene('Abdul Saboor bloom garden', 7);
    const heads = scene.plants.flatMap((p) => [p.flower, ...p.extraHeads]).filter(Boolean);
    expect(heads.length).toBeGreaterThan(8);
    for (const head of heads) {
      expect(1 / head!.squash).toBeGreaterThanOrEqual(1.25);
      expect(1 / head!.squash).toBeLessThanOrEqual(1.45);
      expect(head!.lobes.length).toBeGreaterThanOrEqual(5);
      expect(head!.lobes.length).toBeLessThanOrEqual(7);
      for (const lobe of head!.lobes) {
        expect(lobe.valley).toBeGreaterThanOrEqual(0.9);
        expect(lobe.valley).toBeLessThanOrEqual(0.97);
      }
      expect(Math.abs(head!.rotation)).toBeLessThanOrEqual(24);
    }
    // Tilt variation actually happens across a phrase.
    expect(Math.max(...heads.map((h) => Math.abs(h!.rotation)))).toBeGreaterThan(12);
  });

  it('swirl is a flattened ellipse with a transverse bar past it', () => {
    const html = markup();
    const swirl = pathPoints(html, 'data-swirl="true"');
    const bar = pathPoints(html, 'data-swirl-bar="true"');
    expect(swirl.length).toBeGreaterThan(30);
    // Flattened: much wider than tall, never a circular target.
    expect(span(swirl, 'x') / span(swirl, 'y')).toBeGreaterThan(1.7);
    // Bar extends beyond the spiral toward both edges.
    expect(span(bar, 'x')).toBeGreaterThan(span(swirl, 'x') * 1.25);
    // Every head and mini carries swirl, bar and lower wave.
    const total = count(html, 'data-rose="scalloped"') + count(html, 'data-bud="mini-rose"');
    expect(count(html, 'data-swirl="true"')).toBe(total);
    expect(count(html, 'data-swirl-bar="true"')).toBe(total);
    expect(count(html, 'data-lower-contour="true"')).toBe(total);
    const source = readFileSync(new URL('../components/BloomScene.tsx', import.meta.url), 'utf8');
    expect(source).toContain('1.5 + ((Math.abs(Math.round(startDeg)) % 51) / 100)');
    for (const gone of ['petalPaths', 'sepalPath', 'calyxPath', 'data-leaf-fold', 'data-leaf-veins']) {
      expect(source, gone).not.toContain(gone);
    }
  });

  it('lower wave is three shallow U scallops below the swirl', () => {
    const html = markup();
    const d = html.match(/<path data-lower-contour="true"[^>]* d="([^"]+)"/)?.[1] ?? '';
    expect((d.match(/Q/g) ?? []).length).toBe(3);
    const wave = pathPoints(html, 'data-lower-contour="true"');
    const swirl = pathPoints(html, 'data-swirl="true"');
    // Solid band between swirl and wave: wave starts below swirl bottom.
    expect(Math.min(...wave.map((p) => p.y))).toBeGreaterThan(Math.max(...swirl.map((p) => p.y)));
  });

  it('small scale is a miniature rose and leaves have one vein', () => {
    const html = markup('rose-noir', 'high', 'Abdul Saboor bloom garden roses');
    expect(count(html, 'data-bud="mini-rose"')).toBeGreaterThan(0);
    expect(html).not.toContain('data-bud-fold');
    expect(count(html, 'data-leaf-vein="true"')).toBeGreaterThan(4);
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('holds on every Bloom palette and at low tier', () => {
    for (const palette of WORLD_PALETTES.bloom) {
      const html = markup(palette, 'high', 'bloom');
      const total = count(html, 'data-rose="scalloped"') + count(html, 'data-bud="mini-rose"');
      expect(count(html, 'data-swirl-bar="true"'), palette).toBe(total);
      expect(html, palette).not.toMatch(/NaN|Infinity/);
    }
    const low = markup('rose-noir', 'low');
    const high = markup('rose-noir', 'high');
    expect(count(low, 'data-swirl="true"')).toBe(count(high, 'data-swirl="true"'));
    expect(count(low, '<path')).toBeLessThan(count(high, '<path'));
  });

  it('Poster and Export share the same BloomScene heads', () => {
    const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');
    expect(poster).toContain("from './BloomScene'");
    expect(poster).toContain('<BloomScene');
  });

  it('service worker is v125', () => {
    expect(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'))
      .toContain("const CACHE = 'typeverse-v125'");
  });
});
