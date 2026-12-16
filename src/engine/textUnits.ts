// User-perceived characters, not UTF-16 units or bare code
// points. A combining accent, Indic conjunct, flag or ZWJ
// sequence must plant, count, wrap and delete as one letter.

type GraphemeSegmenter = {
  segment: (input: string) => Iterable<{ segment: string }>;
};

let segmenter: GraphemeSegmenter | null | undefined;

function graphemeSegmenter(): GraphemeSegmenter | null {
  if (segmenter !== undefined) return segmenter;
  const Segmenter = (Intl as typeof Intl & {
    Segmenter?: new (
      locale: undefined,
      options: { granularity: 'grapheme' },
    ) => GraphemeSegmenter;
  }).Segmenter;
  segmenter = Segmenter
    ? new Segmenter(undefined, { granularity: 'grapheme' })
    : null;
  return segmenter;
}

/** Split into grapheme clusters. The fallback keeps combining
 * marks, variation selectors, emoji modifiers, ZWJ sequences,
 * regional-indicator pairs and CRLF together on older engines. */
export function graphemeUnits(value: string): string[] {
  const native = graphemeSegmenter();
  if (native) {
    return [...native.segment(value)].map((part) => part.segment);
  }
  const units: string[] = [];
  for (const char of value) {
    const previous = units[units.length - 1];
    const joinsPrevious = previous !== undefined && (
      /[\p{M}\p{Emoji_Modifier}\u200d\ufe0e\ufe0f]/u.test(char)
      || previous.endsWith('\u200d')
      || (previous === '\r' && char === '\n')
      || (/^[\u{1f1e6}-\u{1f1ff}]$/u.test(char)
        && [...previous].length % 2 === 1
        && /^[\u{1f1e6}-\u{1f1ff}]+$/u.test(previous))
    );
    if (joinsPrevious) units[units.length - 1] += char;
    else units.push(char);
  }
  return units;
}

export function graphemeLength(value: string): number {
  return graphemeUnits(value).length;
}

export function removeLastGrapheme(value: string): string {
  return graphemeUnits(value).slice(0, -1).join('');
}

const RTL_STRONG = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Imperial_Aramaic}\p{Script=Palmyrene}\p{Script=Nabataean}\p{Script=Hatran}\p{Script=Old_Hungarian}\p{Script=Old_North_Arabian}\p{Script=Old_South_Arabian}\p{Script=Manichaean}\p{Script=Avestan}\p{Script=Inscriptional_Parthian}\p{Script=Inscriptional_Pahlavi}\p{Script=Old_Turkic}\p{Script=Hanifi_Rohingya}\p{Script=Yezidi}\p{Script=Chorasmian}\p{Script=Elymaic}\p{Script=Old_Sogdian}\p{Script=Sogdian}\p{Script=Old_Uyghur}]/u;
const LTR_STRONG = /[\p{L}\p{N}]/u;

/** Direction of one space-delimited run from its first strong
 * character. Digits and punctuation inherit the run direction,
 * matching how a typer reads the word they just planted. */
const DECIMAL_DIGIT = /\p{Nd}/u;

export function runDirection(value: string): 'ltr' | 'rtl' {
  for (const char of value) {
    // Digits are weak: Arabic-Indic digits keep left-to-right
    // order and never set a run or paragraph direction alone.
    if (DECIMAL_DIGIT.test(char)) continue;
    if (RTL_STRONG.test(char)) return 'rtl';
    if (LTR_STRONG.test(char)) return 'ltr';
  }
  return 'ltr';
}

/** Paragraph base direction from the first strong letter.
 * Leading digits or punctuation must not flip an Arabic
 * paragraph to LTR before its first real letter arrives. */
export function paragraphDirection(value: string): 'ltr' | 'rtl' {
  return runDirection(value);
}

/** Strong direction of one grapheme, or null for neutrals
 * (punctuation, marks) that inherit their neighbours. Digits
 * keep left-to-right internal order even inside RTL text. */
export function graphemeDirection(value: string): 'ltr' | 'rtl' | null {
  for (const char of value) {
    if (DECIMAL_DIGIT.test(char)) return 'ltr';
    if (RTL_STRONG.test(char)) return 'rtl';
    if (LTR_STRONG.test(char)) return 'ltr';
  }
  return null;
}

export function isRtlRun(value: string): boolean {
  return runDirection(value) === 'rtl';
}

/** CSS clip inset for a reveal that follows reading direction:
 * LTR artwork opens from the left, RTL from the right. */
export function revealInset(text: string, reveal: number): string {
  const hidden = Math.max(0, Math.min(1, 1 - reveal)) * 100;
  return runDirection(text) === 'rtl'
    ? `inset(0 0 0 ${hidden}%)`
    : `inset(0 ${hidden}% 0 0)`;
}
