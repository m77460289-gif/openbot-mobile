import type { Message, MessagePart } from '@openbot-mobile/contracts';

/** Maximum number of characters copied into a quote block. */
export const QUOTE_TEXT_LIMIT = 400;

type QuoteSource = Pick<Message, 'parts'>;

/** Extracts quotable text: message text parts, or attachment names as a fallback. */
export function messageQuoteText(message: QuoteSource): string {
  const text = message.parts
    .filter((part): part is Extract<MessagePart, { type: 'text' }> => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
    .trim();
  if (text) return text;
  return message.parts
    .filter((part): part is Extract<MessagePart, { type: 'file' }> => part.type === 'file')
    .map((part) => part.name)
    .join(', ')
    .trim();
}

/** System notices are not quotable; messages need text or an attachment. */
export function canQuoteMessage(message: Pick<Message, 'role' | 'parts'>): boolean {
  return message.role !== 'system' && messageQuoteText(message).length > 0;
}

/** Normalizes line endings, trims trailing spaces and caps the quoted text. */
export function truncateQuoteText(text: string, limit = QUOTE_TEXT_LIMIT): string {
  const normalized = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .trim();
  const chars = Array.from(normalized);
  const cap = Math.max(1, Math.floor(limit));
  if (chars.length <= cap) return normalized;
  return `${chars.slice(0, cap - 1).join('').trimEnd()}…`;
}

/**
 * Builds an editable Markdown blockquote for the composer.
 * Every line is prefixed with "> " so the quoted text stays visually distinct.
 */
export function buildQuoteBlock(message: QuoteSource, limit = QUOTE_TEXT_LIMIT): string {
  const source = messageQuoteText(message);
  if (!source) return '';
  return truncateQuoteText(source, limit)
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n');
}

/** Prepends a quote block to the current composer draft, keeping the user's text. */
export function prependQuoteBlock(draft: string, block: string): string {
  if (!block) return draft;
  if (!draft.trim()) return `${block}\n\n`;
  return `${block}\n\n${draft.replace(/^\n+/, '')}`;
}
