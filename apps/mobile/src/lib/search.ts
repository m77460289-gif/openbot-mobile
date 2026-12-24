import { findSearchMatchRanges, normalizeSearchQuery } from '@openbot-mobile/contracts';

export { normalizeSearchQuery };
export { MESSAGE_SEARCH_QUERY_MAX, MESSAGE_SEARCH_DEFAULT_LIMIT } from '@openbot-mobile/contracts';

export interface SearchHighlightSegment {
  text: string;
  match: boolean;
}

/**
 * Splits `text` into plain and matched segments for rendering a search result
 * snippet. Matching uses the same normalization as the host (case-insensitive
 * ASCII, Arabic/Persian letter variants, collapsed whitespace).
 */
export function splitSearchHighlight(text: string, query: string): SearchHighlightSegment[] {
  if (!text) return [];
  const ranges = findSearchMatchRanges(text, query);
  if (ranges.length === 0) return [{ text, match: false }];
  const segments: SearchHighlightSegment[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start > cursor) segments.push({ text: text.slice(cursor, range.start), match: false });
    segments.push({ text: text.slice(range.start, range.end), match: true });
    cursor = range.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });
  return segments;
}
