import { graphemeUnits } from './textUnits';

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
export type LookKind = 'background' | 'background-mode' | 'style' | 'world';

export interface LookBurst {
  kind: LookKind;
  at: number;
  startedAt: number;
}

/** Rapid look exploration is one undo step, like a typing
 * burst. Arrow-keying through twelve palettes used to push
 * twelve snapshots and evict the words Undo exists for. A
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
 * the letter itself. After an edit, a cut whose letter moved or
 * changed must not silently prune the new growth in its place:
 * backspacing a pruned letter and retyping it grows fresh.
 * Replace edits clear every cut. */
export function livePrunedIds(
  prunedIds: string[],
  previousText: string,
  nextText: string,
  seed: number,
): string[] {
  if (editKind(previousText, nextText) === 'replace') return [];
  const chars = graphemeUnits(nextText);
  return prunedIds.filter((id) => {
    const plant = id.match(/^plant-(\d+)-(\d+)-([\s\S]+)$/u);
    if (plant) {
      return Number(plant[1]) === seed
        && chars[Number(plant[2])] === plant[3];
    }
    const runner = id.match(/^runner-(\d+)-(\d+)$/);
    if (runner) {
      if (Number(runner[1]) !== seed) return false;
      const from = Number(runner[2]);
      // A runner cut belongs to one endpoint pair. Deleting the
      // endpoint and retyping a different letter must grow a
      // fresh connector, not inherit the old snip. The previous
      // endpoint char is known only when text shrank or grew at
      // the end, which is exactly the append/backspace grammar.
      const previousChars = graphemeUnits(previousText);
      let to = from + 1;
      while (to < previousChars.length && previousChars[to] === ' ') to += 1;
      return from < chars.length && chars[from] !== ' '
        && to < chars.length && chars[to] !== ' '
        && previousChars[from] === chars[from]
        && previousChars[to] === chars[to];
    }
    const tail = id.match(/^tail-(\d+)-(\d+)-(-?1)$/);
    if (tail) {
      if (Number(tail[1]) !== seed) return false;
      const index = Number(tail[2]);
      const previousChars = graphemeUnits(previousText);
      if (index >= chars.length || chars[index] === ' '
        || previousChars[index] !== chars[index]) return false;
      // Edge tails only: an internal letter has no tail, and a
      // cut must not resurrect when it becomes an edge again
      // after append then backspace. Previous edge check does it.
      const letters = chars.map((char, i) => (char === ' ' ? -1 : i)).filter((i) => i >= 0);
      const previousLetters = previousChars.map((char, i) => (char === ' ' ? -1 : i)).filter((i) => i >= 0);
      return tail[3] === '-1'
        ? letters[0] === index && previousLetters[0] === index
        : letters[letters.length - 1] === index
          && previousLetters[previousLetters.length - 1] === index;
    }
    return false;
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
