import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../App.tsx');
const poster = read('../components/Poster.tsx');
const exportPanel = read('../components/ExportPanel.tsx');
const styles = read('../styles.css');

describe('simplify v52', () => {
  it('keeps essential stage actions visible and moves secondary actions to More', () => {
    for (const copy of ['share', 'regrow', 'undo', 'More actions', 'Clear words', 'Help and shortcuts']) {
      expect(app).toContain(copy);
    }
    // Plain group, not a menu pattern: two buttons and a credit
    // line never met menu keyboard expectations.
    expect(app).not.toContain('aria-haspopup="menu"');
    expect(app).toContain('role="group"');
    expect(app).toContain('Call butterfly visitor');
    expect(app).toContain('Export');
  });

  it('removes repeated labels, credit, disabled worlds and the panel guide', () => {
    for (const source of [app, poster]) {
      expect(source).not.toContain('group-label');
      expect(source).not.toContain('soon');
      expect(source).not.toContain('ember <span');
    }
    expect(app).not.toContain('background-status');
    expect(app).not.toContain('Panel guide');
    expect(app).not.toContain('className="credit"');
    expect(poster).not.toContain('poster-credit');
    expect(poster).not.toContain('poster-visitor-heading');
  });

  it('shows the teaching hint only before the first word', () => {
    expect(app).toContain('{!state.text && (');
    expect(app).toContain('hintForWorldStyle(state.world, styleMode)');
  });

  it('uses one background-mode toggle on stage and Poster', () => {
    expect(app).toContain('Background mode:');
    expect(app).toContain("changeBackgroundMode(state.backgroundMode === 'minimal' ? 'themed' : 'minimal')");
    expect(poster).toContain('Background mode:');
    expect(poster).toContain("onBackgroundModeChange?.(backgroundMode === 'minimal' ? 'themed' : 'minimal')");
    expect(app).not.toContain('BACKGROUND_MODES.map');
    expect(poster).not.toContain('BACKGROUND_MODES.map');
  });

  it('simplifies Poster to Words, Look, Motion and Export with palette dots', () => {
    for (const copy of ['>Words<', '>Look<', '>Motion<', '>Export<', 'poster-palette-dots', 'Call butterfly visitor', 'Settled PNG']) {
      expect(poster).toContain(copy);
    }
    expect(poster).not.toContain('World and style');
  });

  it('keeps Export choices and status without repeated help paragraphs', () => {
    for (const copy of ['format', 'frame', 'motion', 'exportStatusLine', 'Pause preview', 'Restart', 'Cancel export']) {
      expect(exportPanel).toContain(copy);
    }
    expect(exportPanel).not.toContain('EXPORT_FORMAT_HELP[saveMode]}</p>');
  });

  it('keeps 44px targets for the simplified controls', () => {
    expect(styles).toContain('.more-button { min-width: 44px;');
    expect(styles).toContain('.visitor-trigger { width: 44px;');
    expect(styles).toContain('.poster-palette-dot {\n  width: 44px;\n  height: 44px;');
  });
});
