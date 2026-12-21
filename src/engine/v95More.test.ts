import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('v95 mobile layout', () => {
  it('is one unified dock, not floating pieces', () => {
    const app = read('../App.tsx');
    const css = read('../styles.css');
    expect(app).toContain('chrome-bottom-right dock');
    // Export lives inside the dock controls row.
    const controls = app.slice(app.indexOf('chrome-bottom-right dock'), app.indexOf('chrome-bottom-right dock') + 7000);
    expect(controls).toContain('export-pill');
    expect(controls).toContain('background-mode-toggle');
    expect(controls).toContain('theme-dots');
    expect(css).toContain('.chrome-bottom-right.dock {');
    expect(css).toContain('border-radius: 20px;');
    expect(css).toContain('.dock .background-controls {');
  });

  it('hint and stage reserve follow measured dock height', () => {
    const app = read('../App.tsx');
    const css = read('../styles.css');
    expect(app).toContain('ResizeObserver');
    expect(app).toContain("'--dock-height': `${dockHeight}px`");
    expect(app).toContain('Math.max(0, dockHeight - 70)');
    expect(css).toContain('var(--dock-height, 104px) + 12px');
    // No fixed hint offset that can drift from the dock.
    expect(css.slice(css.indexOf('v95 mobile layout'))).not.toContain('+ 162px');
  });

  it('typeface cells are equal Aa only on phones, no clipped name', () => {
    const css = read('../styles.css');
    const v95 = css.slice(css.indexOf('v95 mobile layout'));
    expect(v95).toContain('.dock .typeface-option .typeface-name,');
    expect(v95).toContain('.dock .typeface-option.selected .typeface-name { display: none; }');
    expect(v95).toContain('flex: 1 1 0;');
  });

  it('palette dots are diagonal two-tone with a slim ring', () => {
    const app = read('../App.tsx');
    const poster = read('../components/Poster.tsx');
    const css = read('../styles.css');
    expect(app).toContain('<PaletteIcon option={option}');
    expect(poster).toContain('<PaletteIcon option={option}');
    expect(app).not.toContain('linear-gradient(90deg, ${option.page}');
    expect(css).toContain('box-shadow: 0 0 0 1.5px var(--ui-text);');
  });

  it('chrome type is px so font scaling cannot blow it apart', () => {
    const css = read('../styles.css');
    const v95 = css.slice(css.indexOf('v95 mobile layout'));
    expect(v95).toContain('font-size: 12px;');
    expect(v95).toContain('.dock .typeface-aa { font-size: 17px;');
    expect(v95).toContain('min-height: 40px;');
  });

  it('bumps the service worker cache', () => {
    expect(read('../../public/sw.js')).toContain("const CACHE = 'typeverse-v129';");
  });
});
