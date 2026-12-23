import { describe, expect, test } from 'bun:test';
import type { Message, MessagePart, MessageRole } from '@openbot-mobile/contracts';
import {
  buildQuoteBlock,
  canQuoteMessage,
  messageQuoteText,
  prependQuoteBlock,
  truncateQuoteText,
} from '../src/lib/quotes';

const base = {
  messageId: 'msg_1',
  createdAt: '2026-12-22T10:00:00.000Z',
  updatedAt: '2026-12-22T10:00:00.000Z',
};

function message(parts: MessagePart[], role: MessageRole = 'user'): Message {
  return {
    id: 'msg_1',
    agentId: 'ag_1',
    sessionId: null,
    role,
    status: 'completed',
    clientMessageId: null,
    error: null,
    usage: null,
    createdAt: '2026-12-22T10:00:00.000Z',
    completedAt: '2026-12-22T10:00:01.000Z',
    pinned: false,
    pinnedAt: null,
    parts,
  };
}

function text(value: string, idx = 0): MessagePart {
  return { ...base, id: `part_${idx}`, idx, type: 'text', text: value };
}

function file(name: string, idx = 0): MessagePart {
  return {
    ...base,
    id: `part_${idx}`,
    idx,
    type: 'file',
    path: `uploads/${name}`,
    name,
    mime: 'text/plain',
  };
}

describe('messageQuoteText', () => {
  test('joins text parts and ignores non-text parts', () => {
    const source = message([
      { ...base, id: 'part_t', idx: 0, type: 'thinking', text: 'secret' },
      text('  first line  ', 1),
      file('note.txt', 2),
      text('second line', 3),
    ]);
    expect(messageQuoteText(source)).toBe('first line  \nsecond line');
  });

  test('falls back to attachment names when there is no text', () => {
    expect(messageQuoteText(message([file('a.txt'), file('b.png', 1)]))).toBe('a.txt, b.png');
    expect(messageQuoteText(message([]))).toBe('');
  });
});

describe('canQuoteMessage', () => {
  test('allows user and assistant messages with content, rejects system and empty', () => {
    expect(canQuoteMessage(message([text('hello')], 'user'))).toBe(true);
    expect(canQuoteMessage(message([file('a.txt')], 'assistant'))).toBe(true);
    expect(canQuoteMessage(message([text('notice')], 'system'))).toBe(false);
    expect(canQuoteMessage(message([], 'assistant'))).toBe(false);
  });
});

describe('buildQuoteBlock', () => {
  test('prefixes every line as a blockquote and normalizes line endings', () => {
    const block = buildQuoteBlock(message([text('line one   \r\nline two\r\n\r\nline four')]));
    expect(block).toBe('> line one\n> line two\n>\n> line four');
    expect(buildQuoteBlock(message([]))).toBe('');
  });

  test('caps long text at the requested limit without splitting surrogate pairs', () => {
    expect(truncateQuoteText('1234567890', 5)).toBe('1234…');
    expect(truncateQuoteText('short', 50)).toBe('short');
    const emoji = truncateQuoteText('😀😀😀', 2);
    expect(Array.from(emoji)).toEqual(['😀', '…']);
    expect(emoji).not.toContain('\uFFFD');
    expect(buildQuoteBlock(message([text('abcdefgh')]), 4)).toBe('> abc…');
  });
});

describe('prependQuoteBlock', () => {
  test('prepends a quote with a blank line and keeps the existing draft', () => {
    expect(prependQuoteBlock('my reply', '> quoted')).toBe('> quoted\n\nmy reply');
    expect(prependQuoteBlock('', '> quoted')).toBe('> quoted\n\n');
    expect(prependQuoteBlock('  ', '> quoted')).toBe('> quoted\n\n');
    expect(prependQuoteBlock('\n\nmy reply', '> quoted')).toBe('> quoted\n\nmy reply');
    expect(prependQuoteBlock('my reply', '')).toBe('my reply');
  });
});
