import { describe, expect, it } from 'vitest';
import {
  deleteLastWord, editKind, isComposingEvent, shouldCoalesceEdit,
  stripLeadingSpaces,
} from './typing';

describe('typing comfort', () => {
  it('deletes the last word for Ctrl/Alt+Backspace', () => {
    expect(deleteLastWord('ABDUL SABOOR')).toBe('ABDUL ');
    expect(deleteLastWord('ABDUL SABOOR ')).toBe('ABDUL ');
    expect(deleteLastWord('ABDUL')).toBe('');
    expect(deleteLastWord('ABDUL ')).toBe('');
    expect(deleteLastWord('')).toBe('');
    expect(deleteLastWord('a  b')).toBe('a  ');
    expect(deleteLastWord('hello, world!')).toBe('hello, ');
  });

  it('classifies appends, deletes and replaces', () => {
    expect(editKind('ab', 'abc')).toBe('append');
    expect(editKind('abc', 'ab')).toBe('delete');
    expect(editKind('abc', 'axc')).toBe('replace');
    expect(editKind('', 'a')).toBe('append');
    expect(editKind('a', '')).toBe('delete');
  });

  it('coalesces one typing burst into one undo step', () => {
    const burst = { at: 1000, kind: 'append' as const, count: 3 };
    expect(shouldCoalesceEdit(burst, 'append', 1400)).toBe(true);
    expect(shouldCoalesceEdit(burst, 'append', 1900)).toBe(false);
    expect(shouldCoalesceEdit(burst, 'delete', 1200)).toBe(false);
    expect(shouldCoalesceEdit(burst, 'replace', 1200)).toBe(false);
    expect(shouldCoalesceEdit(null, 'append', 1200)).toBe(false);
    expect(shouldCoalesceEdit({ at: 1000, kind: 'delete', count: 24 }, 'delete', 1100)).toBe(false);
    expect(shouldCoalesceEdit({ at: 1000, kind: 'delete', count: 23 }, 'delete', 1100)).toBe(true);
    expect(shouldCoalesceEdit(burst, 'append', 1400, 'bloom ')).toBe(false);
    expect(shouldCoalesceEdit({ at: 3400, startedAt: 1000, kind: 'append', count: 4 }, 'append', 3600, 'bloom')).toBe(false);
  });

  it('detects IME composition so Enter and Backspace stay native', () => {
    expect(isComposingEvent({ isComposing: true, key: 'Enter' })).toBe(true);
    expect(isComposingEvent({ keyCode: 229, key: 'Backspace' })).toBe(true);
    expect(isComposingEvent({ key: 'Process' })).toBe(true);
    expect(isComposingEvent({ key: 'Enter' })).toBe(false);
    expect(isComposingEvent({ key: 'a' })).toBe(false);
  });

  it('ignores leading spaces but keeps inner and trailing ones', () => {
    expect(stripLeadingSpaces('  hello world ')).toBe('hello world ');
    expect(stripLeadingSpaces('   ')).toBe('');
    expect(stripLeadingSpaces('hello')).toBe('hello');
  });
});
