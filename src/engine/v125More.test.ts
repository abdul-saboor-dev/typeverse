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

  it('rosette petals replace swirl, bar and lower wave', () => {
    const html = markup();
    const heads = count(html, 'data-flower="rosette"');
    expect(heads).toBeGreaterThan(8);
    expect(count(html, 'data-petal="outer"')).toBe(heads * 6);
    expect(count(html, 'data-petal="inner"')).toBe(heads * 5);
    expect(count(html, 'data-flower-centre="true"')).toBe(heads);
    for (const gone of ['data-swirl', 'data-lower-contour', 'data-rose="scalloped"']) {
      expect(html, gone).not.toContain(gone);
    }
    const source = readFileSync(new URL('../components/BloomScene.tsx', import.meta.url), 'utf8');
    for (const gone of ['petalPaths', 'sepalPath', 'calyxPath', 'data-leaf-fold', 'data-leaf-veins']) {
      expect(source, gone).not.toContain(gone);
    }
  });

  it('small scale is a closed bud and leaves have one vein', () => {
    const html = markup('rose-noir', 'high', 'Abdul Saboor bloom garden roses');
    expect(count(html, 'data-bud="closed"')).toBeGreaterThan(0);
    expect(html).not.toContain('data-bud-fold');
    expect(count(html, 'data-leaf-vein="true"')).toBeGreaterThan(4);
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('holds on every Bloom palette and at low tier', () => {
    for (const palette of WORLD_PALETTES.bloom) {
      const html = markup(palette, 'high', 'bloom');
      const total = count(html, 'data-flower=\"rosette\"');
      expect(count(html, 'data-flower-centre="true"'), palette).toBe(total);
      expect(html, palette).not.toMatch(/NaN|Infinity/);
    }
    const low = markup('rose-noir', 'low');
    const high = markup('rose-noir', 'high');
    expect(count(low, 'data-flower-centre="true"')).toBe(count(high, 'data-flower-centre="true"'));
    expect(count(low, '<path')).toBeLessThan(count(high, '<path'));
  });

  it('Poster and Export share the same BloomScene heads', () => {
    const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');
    expect(poster).toContain("from './BloomScene'");
    expect(poster).toContain('<BloomScene');
  });

  it('service worker is v125', () => {
    expect(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'))
      .toContain("const CACHE = 'typeverse-v129'");
  });
});
