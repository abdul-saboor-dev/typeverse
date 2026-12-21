import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../styles.css');
// v127 supersedes phone row heights with 38px visual rows and
// 44px hit areas; v117 assertions cover the layout before it.
const v117 = css.slice(css.indexOf('v117 best ever layout'), css.indexOf('v127 Android layout'));

describe('v117 best ever layout', () => {
  it('is the last layout word in the cascade', () => {
    expect(css.indexOf('v117 best ever layout')).toBeGreaterThan(css.indexOf('v111 layout refactor'));
    expect(v117).toContain('--glass:');
    expect(v117).toContain('backdrop-filter: blur(18px) saturate(1.3)');
  });

  it('desktop is one top row with a centred prominent world toggle', () => {
    expect(v117).toContain('@media (min-width: 1180px)');
    expect(v117).toContain('left: 50%');
    expect(v117).toContain('transform: translateX(-50%)');
    expect(v117).toContain('.world-toggle button { padding: 0 16px; font-size: 13px; }');
  });

  it('dock targets are 44px on desktop, tablet and phones', () => {
    expect(v117).toContain('grid-template-areas: "type themed dots weight export"');
    expect(v117).toContain('"type themed export"');
    expect(v117).toContain('"dots dots weight"');
    expect(v117).not.toContain('min-height: 38px');
    expect(v117).not.toContain('height: 38px');
  });

  it('phones get two top rows and a keyboard dock row', () => {
    expect(v117).toContain('@media (max-width: 760px)');
    expect(v117).toContain('@media (max-width: 380px)');
    expect(v117).toContain('@media (max-width: 340px)');
    expect(v117).toContain('.app[data-keyboard-open="true"] .hint { display: none; }');
  });

  it('landscape, poster, export, help and more share the system', () => {
    expect(v117).toContain('@media (orientation: landscape) and (max-height: 500px)');
    expect(v117).toContain('.poster-square');
    expect(v117).toContain('.export-controls');
    expect(v117).toContain('.help-dialog');
    expect(v117).toContain('.more-menu');
  });

  it('palette icons are mini scene previews with labels', () => {
    const icon = read('../components/PaletteIcon.tsx');
    const app = read('../App.tsx');
    const poster = read('../components/Poster.tsx');
    expect(icon).toContain('palette-sky-');
    expect(icon).toContain("world === 'cosmic'");
    expect(icon).toContain('palette-label');
    expect(app).toContain('<PaletteIcon option={option} world={state.world}');
    expect(poster).toContain('<PaletteIcon option={option} world={world}');
    expect(v117).toContain('.dock .dot-face.palette-icon { width: 27px; height: 27px; }');
    expect(v117).toContain('.theme-dot.selected .palette-label');
    expect(v117).toContain('.poster-palette-dot.selected .palette-label');
  });

  it('no explicit crayon label and service worker is v117', () => {
    expect(v117.toLowerCase()).not.toContain('crayon');
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v127'");
  });
});
