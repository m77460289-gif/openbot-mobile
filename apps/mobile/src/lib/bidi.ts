/**
 * Unicode bidi isolation helpers for mixed Persian/Latin UI text.
 *
 * Persian (RTL) sentences frequently embed Latin names, paths, commands and
 * versions. Without isolation the bidi algorithm lets a leading Latin word
 * flip the whole line to LTR or moves punctuation (`.`, `:`, `/`, `«»`) to
 * the wrong side of the sentence.
 *
 * - `isolateLtr` wraps a known Latin/technical token or phrase in an LTR
 *   isolate (U+2066 LRI … U+2069 PDI).
 * - `isolateRtl` wraps a known Persian/RTL phrase (RLI … PDI).
 * - `isolate` uses a first-strong isolate (U+2068 FSI … U+2069 PDI), so the
 *   direction follows the first strong character of the wrapped value.
 * - `detectDirection` / `autoTextStyle` choose a base direction for whole
 *   blocks (chat messages, Markdown paragraphs, tool output, file names).
 *   Any Persian/Arabic letter makes the block RTL so Persian sentences keep
 *   their reading order even when they start with a Latin name/number; blocks
 *   without RTL letters (English prose, code, paths) become LTR and keep
 *   their punctuation when the UI is RTL. Neutral-only text uses the UI
 *   fallback.
 */

export const LRI = '\u2066';
export const RLI = '\u2067';
export const FSI = '\u2068';
export const PDI = '\u2069';

export type TextDirection = 'ltr' | 'rtl';

export function isolateLtr(value: string): string {
  return value ? `${LRI}${value}${PDI}` : '';
}

export function isolateRtl(value: string): string {
  return value ? `${RLI}${value}${PDI}` : '';
}

export function isolate(value: string): string {
  return value ? `${FSI}${value}${PDI}` : '';
}

const RTL_STRONG = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const LTR_STRONG = /[A-Za-z\u00C0-\u02B8\u0370-\u058F\u1E00-\u1FFF\u2C60-\u2C7F\uA720-\uA7FF]/;

/**
 * Direction of a whole block: RTL if it contains any RTL letter (Persian
 * sentences may start with Latin tokens), otherwise LTR if it has Latin
 * letters, otherwise `fallback`. Mixed inline tokens must be isolated with
 * LRI/RLI/FSI so the surrounding Persian sentence keeps its punctuation.
 */
export function detectDirection(text: string, fallback: TextDirection = 'rtl'): TextDirection {
  let hasLtr = false;
  for (const ch of text) {
    if (RTL_STRONG.test(ch)) return 'rtl';
    if (LTR_STRONG.test(ch)) hasLtr = true;
  }
  return hasLtr ? 'ltr' : fallback;
}

/** Style overrides that align and direct a whole dynamic text block. */
export function autoTextStyle(text: string, fallback: TextDirection = 'rtl') {
  const dir = detectDirection(text, fallback);
  return dir === 'rtl'
    ? ({ writingDirection: 'rtl', textAlign: 'right' } as const)
    : ({ writingDirection: 'ltr', textAlign: 'left' } as const);
}
