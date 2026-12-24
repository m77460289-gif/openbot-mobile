/**
 * Pure helpers and types for chat message search (host + mobile).
 *
 * Matching is a literal, case-insensitive (ASCII) substring match after
 * normalizing Arabic/Persian letter variants and collapsing whitespace runs.
 * SQLite `LIKE` is ASCII case-insensitive too, so the host query and the
 * client-side highlight agree on the same normalized form.
 */

export const MESSAGE_SEARCH_QUERY_MAX = 200;
export const MESSAGE_SEARCH_DEFAULT_LIMIT = 25;
export const MESSAGE_SEARCH_LIMIT_MAX = 50;
export const MESSAGE_SEARCH_SNIPPET_LENGTH = 300;
export const MESSAGE_SEARCH_SNIPPET_CONTEXT = 60;

export interface MessageSearchResult {
  messageId: string;
  author: 'user' | 'assistant';
  snippet: string;
  createdAt: string;
}

export interface MessageSearchResponse {
  agentId: string;
  /** Normalized query actually used for matching. */
  query: string;
  results: MessageSearchResult[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface SearchMatchRange {
  /** Start UTF-16 index in the original text. */
  start: number;
  /** End UTF-16 index (exclusive) in the original text. */
  end: number;
}

/** Single-code-unit replacements shared by the JS normalizer and the host SQL expression. */
export const SEARCH_CHAR_REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
  ['\u064A', '\u06CC'], // Arabic yeh ي → Persian yeh ی
  ['\u0649', '\u06CC'], // Arabic alef maksura ى → Persian yeh ی
  ['\u0643', '\u06A9'], // Arabic kaf ك → Persian kaf ک
  ['\u0629', '\u0647'], // teh marbuta ة → heh ه
  ['\u0623', '\u0627'], // hamza-on-alef أ → alef ا
  ['\u0625', '\u0627'], // hamza-below-alef إ → alef ا
  ['\u0622', '\u0627'], // alef with madda آ → alef ا
];

const CHAR_MAP: Record<string, string> = Object.fromEntries(SEARCH_CHAR_REPLACEMENTS);

/** Normalizes one UTF-16 code unit; the result is always exactly one code unit. */
export function normalizeSearchChar(ch: string): string {
  if (ch >= 'A' && ch <= 'Z') return ch.toLowerCase();
  return CHAR_MAP[ch] ?? ch;
}

export interface NormalizedSearchText {
  /** Normalized text with trimmed edges and collapsed whitespace runs. */
  text: string;
  /** For each code unit of `text`, the start index of its source range in the original string. */
  starts: number[];
  /** For each code unit of `text`, the end index (exclusive) of its source range. */
  ends: number[];
}

/** Builds the normalized text plus a per-code-unit map back to the original string. */
export function normalizeSearchWithMap(value: string): NormalizedSearchText {
  let text = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let spaceStart = -1;
  let spaceEnd = -1;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i]!;
    if (/\s/.test(ch)) {
      if (text.length > 0) {
        if (spaceStart < 0) spaceStart = i;
        spaceEnd = i + 1;
      }
      continue;
    }
    if (spaceStart >= 0) {
      text += ' ';
      starts.push(spaceStart);
      ends.push(spaceEnd);
      spaceStart = -1;
      spaceEnd = -1;
    }
    text += normalizeSearchChar(ch);
    starts.push(i);
    ends.push(i + 1);
  }
  return { text, starts, ends };
}

/** Normalizes arbitrary text for search matching. */
export function normalizeSearchText(value: string): string {
  return normalizeSearchWithMap(value).text;
}

/** Normalizes a user query: trims, collapses whitespace and unifies letter variants. */
export function normalizeSearchQuery(query: string): string {
  return normalizeSearchText(query);
}

/** Finds non-overlapping matches of `query` in `value` and maps them back to original offsets. */
export function findSearchMatchRanges(value: string, query: string, limit = 50): SearchMatchRange[] {
  const normalizedQuery = normalizeSearchQuery(query);
  if (!normalizedQuery || limit <= 0) return [];
  const { text, starts, ends } = normalizeSearchWithMap(value);
  const ranges: SearchMatchRange[] = [];
  let from = 0;
  while (ranges.length < limit) {
    const index = text.indexOf(normalizedQuery, from);
    if (index < 0) break;
    const last = index + normalizedQuery.length - 1;
    ranges.push({ start: starts[index]!, end: ends[last]! });
    from = index + normalizedQuery.length;
  }
  return ranges;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * Builds a bounded snippet around the first match, with `…` markers when text
 * was trimmed. Never splits surrogate pairs.
 */
export function buildSearchSnippet(
  value: string,
  query: string,
  maxLength = MESSAGE_SEARCH_SNIPPET_LENGTH,
  contextBefore = MESSAGE_SEARCH_SNIPPET_CONTEXT,
): string {
  const text = value.replace(/\r\n?/g, '\n').trim();
  const limit = Math.max(1, Math.floor(maxLength));
  if (text.length <= limit) return text;
  const first = findSearchMatchRanges(text, query, 1)[0];
  let start = 0;
  let end = Math.min(text.length, limit);
  if (first) {
    start = Math.max(0, first.start - Math.max(0, contextBefore));
    if (start + limit < first.end) start = Math.max(0, first.end - limit);
    end = Math.min(text.length, start + limit);
  }
  if (start > 0 && start < text.length && isLowSurrogate(text.charCodeAt(start))) start -= 1;
  if (end > 0 && end < text.length && isHighSurrogate(text.charCodeAt(end - 1))) end += 1;
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end)}${suffix}`;
}
