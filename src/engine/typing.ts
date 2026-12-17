import { graphemeUnits, runDirection } from './textUnits';

// Typing comfort rules, kept pure so the stage behaviour is
// testable without a browser: word deletion, undo burst
// coalescing, IME composition detection and leading-space trim.

/** Ctrl/Alt+Backspace: remove the last word and any spaces
 * after it, keeping the space before it so typing continues
 * naturally. "ABDUL SABOOR" becomes "ABDUL ". */
export function deleteLastWord(text: string): string {
  let end = text.length;
  while (end > 0 && text[end - 1] === ' ') end -= 1;
  const trimmed = text.slice(0, end);
  // Word segmentation keeps Ctrl+Backspace useful in scripts
  // written without spaces. Deleting a whole Chinese or
  // Japanese phrase for one word shortcut is never intended.
  try {
    const Segmenter = (Intl as unknown as {
      Segmenter?: new (locale: undefined, options: { granularity: 'word' }) => {
        segment: (value: string) => Iterable<{ segment: string; index: number; isWordLike?: boolean }>;
      };
    }).Segmenter;
    if (Segmenter) {
      const parts = [...new Segmenter(undefined, { granularity: 'word' }).segment(trimmed)];
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        if (parts[i].isWordLike) return trimmed.slice(0, parts[i].index);
      }
      return '';
    }
  } catch { /* fall through to the space rule */ }
  while (end > 0 && text[end - 1] !== ' ') end -= 1;
  return text.slice(0, end);
}

export type EditKind = 'append' | 'delete' | 'replace';

/** How an edit relates to the previous text. Appends and
 * backspaces are the two bursts a typer makes; anything else
 * (paste over a selection, mid-text insert) is a replace. */
export function editKind(previous: string, next: string): EditKind {
  if (next.length > previous.length && next.startsWith(previous)) return 'append';
  if (next.length < previous.length && previous.startsWith(next)) return 'delete';
  return 'replace';
}

export interface EditBurst {
  at: number;
  startedAt?: number;
  kind: 'append' | 'delete';
  count: number;
}

/** One undo step per typing burst, not per keystroke. Holding
 * Backspace or typing a word fast used to flood the 50-entry
 * history, so undo restored one letter at a time and older
 * snapshots were pushed out. A burst is same-direction edits
 * less than 900ms apart, capped so a long held key still
 * leaves a few steps behind. */
export type LookKind = 'background' | 'background-mode' | 'style' | 'world' | 'poster-preset' | 'typeface';

export interface LookBurst {
  kind: LookKind;
  at: number;
  startedAt: number;
}

/** Rapid look exploration is one undo step, like a typing
 * burst. Arrow-keying through eleven palettes used to push
 * eleven snapshots and evict the words Undo exists for. A
 * pause, a different control, or a long exploration starts a
 * fresh step. */
export function shouldCoalesceLook(
  last: LookBurst | null,
  kind: LookKind,
  now: number,
): boolean {
  return Boolean(last && last.kind === kind
    && now - last.at < 1200 && now - last.startedAt < 4000);
}

/** AltGr reports as Ctrl+Alt on many European layouts. A
 * single printable character with both held is typing (@, €,
 * brackets), not a shortcut, wherever focus sits. */
export function isAltGrPrintable(event: {
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  key: string;
}): boolean {
  return Boolean(event.ctrlKey && event.altKey && !event.metaKey
    && [...event.key].length === 1);
}

export function shouldCoalesceEdit(
  last: EditBurst | null,
  kind: EditKind,
  now: number,
  nextText = '',
): boolean {
  if (!last || kind === 'replace') return false;
  if (last.kind !== kind) return false;
  if (now - last.at >= 900) return false;
  // A space ends the word burst, and even steady slow typing
  // gets a fresh undo step after a few seconds.
  if (kind === 'append' && nextText.endsWith(' ')) return false;
  if (last.startedAt !== undefined && now - last.startedAt >= 2500) return false;
  return last.count < 24;
}

/** True while an IME composition is in progress. Enter then
 * confirms the candidate and Backspace edits the composition;
 * neither may clear the garden or delete a planted letter.
 * keyCode 229 is the legacy signal some Android keyboards send. */
export function isComposingEvent(event: {
  isComposing?: boolean;
  keyCode?: number;
  key?: string;
}): boolean {
  return Boolean(event.isComposing) || event.keyCode === 229 || event.key === 'Process';
}

/** Leading spaces never plant anything and push the word off
 * centre while hiding the hint, so typing ignores them.
 * Spaces between and after words are kept exactly. */
export function stripLeadingSpaces(text: string): string {
  return text.replace(/^ +/, '');
}

/** Pruned growth ids encode seed, letter index and (for plants)
 * the letter itself. Edits remap cuts by common prefix/suffix:
 * fixing a typo before a cut shifts it, editing its own letter
 * drops it, and an edge tail expires only when a new letter
 * actually displaces that edge. Inner wrapped-line tails and
 * RTL outer tails therefore survive ordinary typing. */
export function livePrunedIds(
  prunedIds: string[],
  previousText: string,
  nextText: string,
  seed: number,
): string[] {
  const previousChars = graphemeUnits(previousText);
  const chars = graphemeUnits(nextText);
  let prefix = 0;
  while (prefix < previousChars.length && prefix < chars.length
    && previousChars[prefix] === chars[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < previousChars.length - prefix
    && suffix < chars.length - prefix
    && previousChars[previousChars.length - 1 - suffix]
      === chars[chars.length - 1 - suffix]) suffix += 1;
  const delta = chars.length - previousChars.length;
  const mapIndex = (index: number): number | null => {
    if (index < prefix) return index;
    if (index >= previousChars.length - suffix) return index + delta;
    return null;
  };
  const lettersOf = (units: string[]) => units
    .map((char, index) => (char === ' ' ? -1 : index)).filter((i) => i >= 0);
  const previousLetters = lettersOf(previousChars);
  const nextLetters = lettersOf(chars);
  const wordAt = (units: string[], index: number) => {
    let start = index; let end = index;
    while (start > 0 && units[start - 1] !== ' ') start -= 1;
    while (end < units.length && units[end] !== ' ') end += 1;
    return units.slice(start, end).join('');
  };
  return prunedIds.flatMap((id) => {
    const plant = id.match(/^plant-(\d+)-(\d+)-([\s\S]+)$/u);
    if (plant) {
      if (Number(plant[1]) !== seed) return [];
      const local = mapIndex(Number(plant[2]));
      return local !== null && chars[local] === plant[3]
        ? [`plant-${seed}-${local}-${plant[3]}`] : [];
    }
    const runner = id.match(/^runner-(\d+)-(\d+)$/);
    if (runner) {
      if (Number(runner[1]) !== seed) return [];
      const from = Number(runner[2]);
      let to = from + 1;
      while (to < previousChars.length && previousChars[to] === ' ') to += 1;
      const nextFrom = mapIndex(from); const nextTo = mapIndex(to);
      if (nextFrom === null || nextTo === null) return [];
      let endpoint = nextFrom + 1;
      while (endpoint < chars.length && chars[endpoint] === ' ') endpoint += 1;
      return endpoint === nextTo && chars[nextFrom] !== ' '
        && previousChars[from] === chars[nextFrom]
        && previousChars[to] === chars[nextTo]
        ? [`runner-${seed}-${nextFrom}`] : [];
    }
    const tail = id.match(/^tail-(\d+)-(\d+)-(-?1)$/);
    if (tail) {
      if (Number(tail[1]) !== seed) return [];
      const index = Number(tail[2]); const side = tail[3];
      const nextIndex = mapIndex(index);
      if (nextIndex === null || chars[nextIndex] === ' '
        || previousChars[index] !== chars[nextIndex]) return [];
      const prevFirst = previousLetters[0];
      const prevLast = previousLetters[previousLetters.length - 1];
      const nextFirst = nextLetters[0];
      const nextLast = nextLetters[nextLetters.length - 1];
      // A new letter beyond an outer edge displaces that tail.
      // Direction decides which visual side trails: RTL words
      // grow leftwards, so their trailing tail is side -1.
      if (index === prevLast && nextLast > nextIndex) {
        const trailing = runDirection(wordAt(previousChars, index)) === 'rtl' ? '-1' : '1';
        if (side === trailing) return [];
      }
      if (index === prevFirst && nextFirst < nextIndex) {
        const leading = runDirection(wordAt(previousChars, index)) === 'rtl' ? '1' : '-1';
        if (side === leading) return [];
      }
      return [`tail-${seed}-${nextIndex}-${side}`];
    }
    return [];
  });
}

/** True for input events that belong to an IME draft. Gboard
 * reports insertCompositionText even when isComposing is absent,
 * so both signals hold the draft instead of planting it. */
export function shouldHoldCompositionDraft(event: {
  isComposing?: boolean;
  inputType?: string;
}): boolean {
  return Boolean(event.isComposing)
    || event.inputType === 'insertCompositionText';
}

/** Map a Poster selection through text normalisation by
 * normalising each prefix. Sanitising used to rewrite the
 * controlled value and teleport the cursor to the end whenever
 * it removed a leading space, emoji, or over-cap character.
 * Prefix mapping can be off by a collapsed run at the exact
 * boundary, but it stays beside the edit, never at the end. */
export function mapNormalisedSelection(
  value: string,
  start: number | null,
  end: number | null,
  normalise: (text: string) => string,
): { start: number; end: number } {
  const normalisedLength = normalise(value).length;
  const map = (offset: number | null) => Math.min(
    normalisedLength,
    normalise(value.slice(0, offset ?? value.length)).length,
  );
  const mappedStart = map(start);
  const mappedEnd = Math.max(mappedStart, map(end));
  return { start: mappedStart, end: mappedEnd };
}

/** Alt shortcut letter: the printed keycap wins (AZERTY and
 * friends), physical position only when Option turned the key
 * into a glyph. A dead key is composition starting, never a
 * shortcut. */
export function altShortcutKey(key: string, code: string): string {
  if (key === 'Dead') return '';
  if (/^[a-zA-Z]$/.test(key)) return key.toLowerCase();
  return code.startsWith('Key') ? code.slice(3).toLowerCase() : key.toLowerCase();
}
