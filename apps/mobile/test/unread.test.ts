import { describe, expect, test } from 'bun:test';
import type { Message, MessagePart, MessageRole, MessageStatus } from '@openbot-mobile/contracts';
import {
  CHAT_STATE_KEY,
  applySeenMessages,
  decodeChatStateMap,
  emptyAgentChatState,
  firstUnreadMessage,
  firstUnreadTargetId,
  latestMessageSummary,
  latestMessageTimestamp,
  laterIso,
  markChatRead,
  messagePreview,
  messageReadStamp,
  recordChatMessage,
  sanitizeChatStateMap,
  summarizeMessage,
  type AgentChatState,
} from '../src/lib/unread';

const T0 = '2026-12-25T10:00:00.000Z';
const T1 = '2026-12-25T10:01:00.000Z';
const T2 = '2026-12-25T10:02:00.000Z';
const T3 = '2026-12-25T10:03:00.000Z';

function msg(
  id: string,
  createdAt: string,
  options: {
    role?: MessageRole;
    status?: MessageStatus;
    parts?: MessagePart[];
    agentId?: string;
    completedAt?: string | null;
  } = {},
): Message {
  const status = options.status ?? 'completed';
  return {
    id,
    agentId: options.agentId ?? 'ag_1',
    sessionId: null,
    role: options.role ?? 'assistant',
    status,
    clientMessageId: null,
    error: null,
    usage: null,
    createdAt,
    completedAt:
      options.completedAt !== undefined ? options.completedAt : status === 'streaming' ? null : createdAt,
    pinned: false,
    pinnedAt: null,
    parts: options.parts ?? [textPart(`${id} text`)],
  };
}

function textPart(text: string, idx = 0, messageId = 'm'): MessagePart {
  return {
    id: `p_${messageId}_${idx}`,
    messageId,
    idx,
    type: 'text',
    text,
    createdAt: T0,
    updatedAt: T0,
  };
}

function filePart(name: string, idx = 0, messageId = 'm'): MessagePart {
  return {
    id: `f_${messageId}_${idx}`,
    messageId,
    idx,
    type: 'file',
    path: `uploads/${name}`,
    name,
    mime: 'application/octet-stream',
    createdAt: T0,
    updatedAt: T0,
  };
}

function state(overrides: Partial<AgentChatState> = {}): AgentChatState {
  return { ...emptyAgentChatState(), ...overrides };
}

describe('laterIso', () => {
  test('returns the later valid timestamp and ignores missing/invalid values', () => {
    expect(laterIso(T0, T1)).toBe(T1);
    expect(laterIso(T1, T0)).toBe(T1);
    expect(laterIso(T1, T1)).toBe(T1);
    expect(laterIso(null, T0)).toBe(T0);
    expect(laterIso(T0, null)).toBe(T0);
    expect(laterIso(undefined, undefined)).toBeNull();
    expect(laterIso('not-a-date', T0)).toBe(T0);
    expect(laterIso(T0, 'not-a-date')).toBe(T0);
    expect(laterIso('bad', 'worse')).toBeNull();
  });
});

describe('messagePreview / summarizeMessage', () => {
  test('joins text parts, collapses whitespace and ignores thinking/error parts', () => {
    const source = msg('m1', T0, {
      parts: [
        { id: 'p0', messageId: 'm1', idx: 0, type: 'thinking', text: 'secret', createdAt: T0, updatedAt: T0 },
        textPart('  hello\n\n  world  ', 1, 'm1'),
        textPart('again', 2, 'm1'),
        { id: 'e0', messageId: 'm1', idx: 3, type: 'error', message: 'boom', createdAt: T0, updatedAt: T0 },
      ],
    });
    expect(messagePreview(source)).toBe('hello world again');
  });

  test('falls back to attachment names when there is no text', () => {
    const source = msg('m1', T0, { parts: [filePart('a.pdf', 0, 'm1'), filePart('b.png', 1, 'm1')] });
    expect(messagePreview(source)).toBe('📎 a.pdf, b.png');
    expect(messagePreview(msg('empty', T0, { parts: [] }))).toBe('');
  });

  test('truncates by code points without splitting surrogate pairs', () => {
    const source = msg('m1', T0, { parts: [textPart('😀😀😀😀', 0, 'm1')] });
    expect(messagePreview(source, 3)).toBe('😀😀…');
    expect(messagePreview(source, 10)).toBe('😀😀😀😀');
    const cut = messagePreview(source, 3);
    expect(Array.from(cut)).toEqual(['😀', '😀', '…']);
    expect(cut).not.toContain('\uFFFD');
  });

  test('summarizeMessage skips system, local and empty messages', () => {
    expect(summarizeMessage(msg('sys', T0, { role: 'system' }))).toBeNull();
    expect(summarizeMessage(msg('local:1', T0, { role: 'user' }))).toBeNull();
    expect(summarizeMessage(msg('empty', T0, { parts: [] }))).toBeNull();
    expect(summarizeMessage(msg('badtime', 'not-a-date'))).toBeNull();
    expect(summarizeMessage(msg('m1', T0, { role: 'user' }))).toEqual({
      messageId: 'm1',
      role: 'user',
      preview: 'm1 text',
      createdAt: T0,
    });
  });

  test('latestMessageSummary picks the newest non-empty server message', () => {
    const messages = [
      msg('m1', T0, { role: 'user' }),
      msg('m2', T1, { role: 'assistant' }),
      msg('m3', T2, { role: 'assistant', status: 'streaming', parts: [] }),
      msg('local:1', T3, { role: 'user' }),
      msg('m4', T2),
    ];
    expect(latestMessageSummary(messages)).toEqual({
      messageId: 'm4',
      role: 'assistant',
      preview: 'm4 text',
      createdAt: T2,
    });
    expect(latestMessageSummary([])).toBeNull();
  });
});

describe('recordChatMessage', () => {
  test('records an assistant completion as unread while the chat is closed', () => {
    const next = recordChatMessage(emptyAgentChatState(), msg('m1', T1), 'completed', false);
    expect(next.unread).toEqual([{ messageId: 'm1', createdAt: T1 }]);
    expect(next.lastMessage?.messageId).toBe('m1');
    expect(next.lastReadAt).toBeNull();
  });

  test('does not add unread for created/streaming assistant events or user messages', () => {
    const streaming = msg('m1', T1, { status: 'streaming', parts: [textPart('partial', 0, 'm1')] });
    const afterCreated = recordChatMessage(emptyAgentChatState(), streaming, 'created', false);
    expect(afterCreated.unread).toEqual([]);
    expect(afterCreated.lastMessage?.messageId).toBe('m1');

    const userMessage = msg('u1', T2, { role: 'user', status: 'queued' });
    const afterUser = recordChatMessage(afterCreated, userMessage, 'created', false);
    expect(afterUser.unread).toEqual([]);
    expect(afterUser.lastMessage).toMatchObject({ messageId: 'u1', role: 'user' });
  });

  test('ignores completions at or before lastReadAt and deduplicates repeated events', () => {
    const read = state({
      lastReadAt: T2,
      lastMessage: { messageId: 'latest', role: 'assistant', preview: 'latest text', createdAt: T2 },
    });
    const old = recordChatMessage(read, msg('old', T1), 'completed', false);
    expect(old).toBe(read);
    const equal = recordChatMessage(read, msg('eq', T2), 'completed', false);
    expect(equal.unread).toEqual([]);
    expect(equal.lastMessage?.messageId).toBe('eq');

    // With no preview yet, a late completion still fills lastMessage but never unread.
    const filled = recordChatMessage(state({ lastReadAt: T2 }), msg('old', T1), 'completed', false);
    expect(filled.unread).toEqual([]);
    expect(filled.lastMessage?.messageId).toBe('old');

    const first = recordChatMessage(state({ lastReadAt: T1 }), msg('new', T2), 'completed', false);
    expect(first.unread).toEqual([{ messageId: 'new', createdAt: T2 }]);
    const again = recordChatMessage(first, msg('new', T2), 'completed', false);
    expect(again.unread).toEqual([{ messageId: 'new', createdAt: T2 }]);
  });

  test('sorts multiple unread refs oldest first and counts each message once', () => {
    let current = state({ lastReadAt: T0 });
    current = recordChatMessage(current, msg('m2', T3), 'completed', false);
    current = recordChatMessage(current, msg('m1', T1), 'completed', false);
    current = recordChatMessage(current, msg('m3', T2, { status: 'failed' }), 'completed', false);
    expect(current.unread.map((ref) => ref.messageId)).toEqual(['m1', 'm3', 'm2']);
    expect(current.lastMessage?.messageId).toBe('m2');
  });

  test('keeps a newer lastMessage summary when an older event arrives late', () => {
    const read = state({
      lastReadAt: T3,
      lastMessage: { messageId: 'new', role: 'assistant', preview: 'new text', createdAt: T2 },
    });
    const next = recordChatMessage(read, msg('old', T1), 'completed', false);
    expect(next.lastMessage).toBe(read.lastMessage);
    expect(next.unread).toEqual([]);
    expect(next).toBe(read);
  });

  test('advances lastReadAt to the completion stamp and clears every unread ref when the chat is open', () => {
    const openState = state({
      lastReadAt: T0,
      unread: [
        { messageId: 'm1', createdAt: T1 },
        { messageId: 'm2', createdAt: T2 },
      ],
    });
    const completed = msg('m3', T1, { completedAt: T2 });
    const next = recordChatMessage(openState, completed, 'completed', true);
    expect(next.lastReadAt).toBe(T2);
    expect(next.unread).toEqual([]);
    expect(next.lastMessage?.messageId).toBe('m3');
    const duplicate = recordChatMessage(next, completed, 'completed', true);
    expect(duplicate).toBe(next);
  });

  test('counts a reply that started streaming before the chat closed and completed afterwards', () => {
    const streaming = msg('m1', T1, { status: 'streaming', parts: [textPart('part', 0, 'm1')] });
    let current = recordChatMessage(emptyAgentChatState(), streaming, 'created', true);
    expect(current.lastReadAt).toBe(T1);
    expect(current.unread).toEqual([]);

    const completed = msg('m1', T1, { completedAt: T2, parts: [textPart('final reply', 0, 'm1')] });
    current = recordChatMessage(current, completed, 'completed', false);
    expect(current.unread).toEqual([{ messageId: 'm1', createdAt: T1 }]);
    expect(current.lastMessage?.preview).toBe('final reply');

    // Replaying the same completion after the chat was read must not count again.
    const read = markChatRead(current, T2);
    expect(recordChatMessage(read, completed, 'completed', false)).toBe(read);
  });

  test('returns the same object for system/local messages and no-op chatOpen updates', () => {
    const current = state({ lastReadAt: T2, lastMessage: { messageId: 'm2', role: 'assistant', preview: 'm2 text', createdAt: T2 } });
    expect(recordChatMessage(current, msg('sys', T3, { role: 'system' }), 'completed', false)).toBe(current);
    expect(recordChatMessage(current, msg('local:1', T3, { role: 'user' }), 'created', true)).toBe(current);
    const noNewer = recordChatMessage(current, msg('m2', T2), 'created', true);
    expect(noNewer.lastReadAt).toBe(T2);
    expect(noNewer.unread).toEqual([]);
  });
});

describe('messageReadStamp / applySeenMessages', () => {
  test('uses completedAt only for terminal assistant replies', () => {
    expect(messageReadStamp(msg('a', T1, { completedAt: T3 }))).toBe(T3);
    expect(messageReadStamp(msg('u', T1, { role: 'user', completedAt: T3 }))).toBe(T1);
    expect(messageReadStamp(msg('s', T1, { status: 'streaming' }))).toBe(T1);
    expect(messageReadStamp(msg('f', T1, { status: 'failed', completedAt: null }))).toBe(T1);
  });

  test('latestMessageTimestamp prefers a late completion stamp over newer createdAt', () => {
    expect(
      latestMessageTimestamp([
        msg('a1', T1, { completedAt: T3 }),
        msg('u1', T2, { role: 'user' }),
      ]),
    ).toBe(T3);
  });

  test('refreshes preview, advances the read marker and clears unread from seen messages', () => {
    const current = state({
      lastReadAt: T0,
      lastMessage: { messageId: 'old', role: 'assistant', preview: 'old text', createdAt: T0 },
      unread: [{ messageId: 'a1', createdAt: T1 }],
    });
    const messages = [
      msg('u1', T1, { role: 'user' }),
      msg('a1', T2, { completedAt: T3, parts: [textPart('  fresh   reply ', 0, 'a1')] }),
    ];
    expect(applySeenMessages(current, messages)).toEqual({
      lastReadAt: T3,
      lastMessage: { messageId: 'a1', role: 'assistant', preview: 'fresh reply', createdAt: T2 },
      unread: [],
    });
    // Stale cache/messages never regress the read marker or a newer live preview.
    expect(applySeenMessages(current, [msg('u0', T0, { role: 'user' })]).lastMessage).toBe(
      current.lastMessage,
    );
    expect(applySeenMessages(current, [msg('u0', T0, { role: 'user' })]).lastReadAt).toBe(T0);
    const alreadySeen = state({ lastReadAt: T3 });
    expect(applySeenMessages(alreadySeen, [])).toBe(alreadySeen);
    expect(applySeenMessages(alreadySeen, [msg('u0', T1, { role: 'user' })])).not.toBe(alreadySeen);
  });
});

describe('markChatRead', () => {
  test('clears unread refs and advances the read marker without regressing', () => {
    const current = state({
      lastReadAt: T1,
      unread: [{ messageId: 'm2', createdAt: T2 }],
    });
    const read = markChatRead(current, T2);
    expect(read.lastReadAt).toBe(T2);
    expect(read.unread).toEqual([]);
    const older = markChatRead(read, T0);
    expect(older).toBe(read);
    expect(markChatRead(current, null)).toEqual({ ...current, unread: [] });
  });

  test('returns the same object when already read with no unread refs', () => {
    const current = state({ lastReadAt: T2 });
    expect(markChatRead(current, T2)).toBe(current);
    expect(markChatRead(current, T1)).toBe(current);
    const empty = state();
    expect(markChatRead(empty, null)).toBe(empty);
  });
});

describe('latestMessageTimestamp', () => {
  test('returns the newest server user/assistant timestamp and ignores local/system/invalid', () => {
    expect(latestMessageTimestamp([])).toBeNull();
    expect(
      latestMessageTimestamp([
        msg('m1', T0),
        msg('m2', T2, { role: 'user', status: 'sent' }),
        msg('m3', T3, { status: 'streaming' }),
        msg('local:1', T3, { role: 'user' }),
        msg('sys', T3, { role: 'system' }),
        msg('bad', 'nope'),
      ]),
    ).toBe(T3);
    expect(
      latestMessageTimestamp([msg('m1', T0, { role: 'system' }), msg('local:1', T1, { role: 'user' })]),
    ).toBeNull();
  });
});

describe('firstUnreadMessage / firstUnreadTargetId', () => {
  const messages = [
    msg('u1', T0, { role: 'user' }),
    msg('a1', T0),
    msg('u2', T1, { role: 'user' }),
    msg('a2', T1),
    msg('a3', T2),
  ];

  test('finds the first assistant message strictly newer than lastReadAt', () => {
    expect(firstUnreadMessage(messages, T0)?.id).toBe('a2');
    expect(firstUnreadMessage(messages, T1)?.id).toBe('a3');
    expect(firstUnreadMessage(messages, T2)).toBeNull();
    expect(firstUnreadMessage(messages, null)).toBeNull();
    expect(firstUnreadMessage(messages, 'bad')).toBeNull();
  });

  test('prefers the earliest stored unread ref over loaded messages', () => {
    const current = state({
      lastReadAt: T0,
      unread: [
        { messageId: 'a3', createdAt: T2 },
        { messageId: 'a2', createdAt: T1 },
      ],
    });
    expect(firstUnreadTargetId(current, messages)).toBe('a2');
    expect(firstUnreadTargetId(undefined, messages)).toBeNull();
    expect(firstUnreadTargetId(state({ lastReadAt: T1 }), messages)).toBe('a3');
    expect(firstUnreadTargetId(state({ lastReadAt: null }), messages)).toBeNull();
    expect(firstUnreadTargetId(state({ lastReadAt: T2 }), messages)).toBeNull();
  });
});

describe('chat state kv sanitization', () => {
  test('decodes valid maps and survives corrupt JSON or non-object payloads', () => {
    const valid = {
      ag_1: {
        lastReadAt: T2,
        lastMessage: { messageId: 'm2', role: 'assistant', preview: 'hello', createdAt: T2 },
        unread: [{ messageId: 'm3', createdAt: T3 }],
      },
    };
    expect(decodeChatStateMap(JSON.stringify(valid))).toEqual(valid);
    expect(decodeChatStateMap('{broken')).toEqual({});
    expect(decodeChatStateMap('[]')).toEqual({});
    expect(decodeChatStateMap('null')).toEqual({});
    expect(decodeChatStateMap(null)).toEqual({});
    expect(CHAT_STATE_KEY).toBe('chat.state.v1');
  });

  test('drops malformed entries and sanitizes lastReadAt/lastMessage/unread', () => {
    const sanitized = sanitizeChatStateMap({
      bad1: null,
      bad2: [],
      empty: { lastReadAt: 'nope', lastMessage: null, unread: [] },
      ag_1: {
        lastReadAt: 'not-a-date',
        lastMessage: { messageId: 'm1', role: 'system', preview: 'x', createdAt: T0 },
        unread: [
          { messageId: 'm2', createdAt: T2 },
          { messageId: 'm2', createdAt: T2 },
          { messageId: 'm1', createdAt: T1 },
          { messageId: '', createdAt: T1 },
          { messageId: 'm3', createdAt: 'bad' },
          null,
        ],
      },
      ag_2: {
        lastReadAt: T0,
        lastMessage: { messageId: 'm9', role: 'user', preview: '  hi  ', createdAt: T1 },
        unread: 'not-array',
      },
      ag_3: {
        lastMessage: { messageId: 'm1', role: 'assistant', preview: '   ', createdAt: T0 },
      },
    });
    expect(sanitized).toEqual({
      ag_1: {
        lastReadAt: null,
        lastMessage: null,
        unread: [
          { messageId: 'm1', createdAt: T1 },
          { messageId: 'm2', createdAt: T2 },
        ],
      },
      ag_2: {
        lastReadAt: T0,
        lastMessage: { messageId: 'm9', role: 'user', preview: 'hi', createdAt: T1 },
        unread: [],
      },
    });
  });
});
