import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EXPORT_FORMAT_HELP, EXPORT_MOTION_HELP, exportStatusLine,
  posterExportSummary, undoActionState, wordsActionState,
} from './panel';

const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
const exportPanel = readFileSync(new URL('../components/ExportPanel.tsx', import.meta.url), 'utf8');
const poster = readFileSync(new URL('../components/Poster.tsx', import.meta.url), 'utf8');
const recorder = readFileSync(new URL('./recordLoop.ts', import.meta.url), 'utf8');

describe('functional panel v46', () => {
  it('explains disabled word and undo actions', () => {
    expect(wordsActionState('', 'Regrow')).toEqual({ enabled: false, reason: 'Add a word first to regrow' });
    expect(wordsActionState('Bloom', 'Regrow').enabled).toBe(true);
    expect(undoActionState(0).reason).toContain('Nothing to undo');
    expect(undoActionState(3).reason).toContain('3 available');
  });

  it('status line prioritises error, progress, empty, then summary', () => {
    expect(exportStatusLine({ hasWords: true, exporting: 'Loop MP4', percent: 40, error: 'Failed', summary: 'Spec' })).toBe('Failed');
    expect(exportStatusLine({ hasWords: true, exporting: 'Loop MP4', percent: 40, error: '', summary: 'Spec' })).toContain('40%');
    expect(exportStatusLine({ hasWords: false, exporting: '', percent: 0, error: '', summary: 'Spec' })).toContain('Add a word');
    expect(exportStatusLine({ hasWords: true, exporting: '', percent: 0, error: '', summary: 'Spec' })).toBe('Spec');
    expect(posterExportSummary(1080, 3, 30)).toContain('1080 by 1080');
  });

  it('every export format and motion has plain help', () => {
    expect(Object.values(EXPORT_FORMAT_HELP).every((help) => help.length > 12)).toBe(true);
    expect(Object.values(EXPORT_MOTION_HELP).every((help) => help.length > 12)).toBe(true);
  });

  it('stage actions give feedback and no longer fake a selected share', () => {
    expect(app).not.toContain('className="selected" onClick={share}');
    for (const copy of ['New Bloom arrangement grown', 'snapshotChangeLabel', 'Cleared. Undo', 'More actions', 'Clear words', 'Help and shortcuts', 'slider-reset']) {
      expect(app).toContain(copy);
    }
  });

  it('export and poster expose cancel, status and complete controls', () => {
    for (const copy of ['Cancel export', 'Pause preview', 'Restart', 'Type words', 'exportError']) {
      expect(exportPanel).toContain(copy);
    }
    for (const copy of ['Look', 'Cancel export', 'Pause preview', 'Caps are kept. Leading spaces and emoji are removed', 'onShare', 'onUndo']) {
      expect(poster).toContain(copy);
    }
    expect(recorder).toContain('signal?.aborted');
  });
});
