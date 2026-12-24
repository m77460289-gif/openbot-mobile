import { SEARCH_CHAR_REPLACEMENTS } from '@openbot-mobile/contracts';

/**
 * SQL expression that mirrors `normalizeSearchText` from contracts for a text
 * part's JSON payload: unifies Arabic/Persian letters, maps common whitespace
 * (tab/LF/CR) to spaces and collapses runs of spaces. ASCII case folding is
 * handled by SQLite `LIKE` itself.
 */
export const NORMALIZED_TEXT_SQL = (() => {
  let expr = `COALESCE(CAST(json_extract(p.payload_json, '$.text') AS TEXT), '')`;
  for (const [from, to] of SEARCH_CHAR_REPLACEMENTS) {
    expr = `REPLACE(${expr}, '${from}', '${to}')`;
  }
  expr = `REPLACE(REPLACE(REPLACE(${expr}, char(9), ' '), char(10), ' '), char(13), ' ')`;
  // Each pass folds runs of two spaces into one; eight passes handle runs over 256.
  for (let i = 0; i < 8; i += 1) {
    expr = `REPLACE(${expr}, '  ', ' ')`;
  }
  return expr;
})();

/** Escapes `\`, `%` and `_` for a literal `LIKE ... ESCAPE '\'` pattern. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Builds the `%literal%` pattern for a normalized query. */
export function buildSearchLikePattern(normalizedQuery: string): string {
  return `%${escapeLikePattern(normalizedQuery)}%`;
}
