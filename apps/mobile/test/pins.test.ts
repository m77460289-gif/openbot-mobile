import { describe, expect, test } from 'bun:test';
import type { Message, MessageRole, MessageStatus, PinnedMessage } from '@openbot-mobile/contracts';
import { canPinMessage, reconcilePinnedMessages } from '../src/lib/pins';

function message(overrides: Partial<Message> = {}): Message {
  return {
    id: 'msg_1',
    agentId: 'ag_1',
    sessionId: null,
    role: 'user' as MessageRole,
    status: 'completed' as MessageStatus,
    clientMessageId: null,
    error: null,
    usage: null,
    createdAt: '2026-12-22T10:00:00.000Z',
    completedAt: '2026-12-22T10:00:01.000Z',
    pinned: false,
    pinnedAt: null,
    parts: [],
    ...overrides,
  };
}

function pin(messageId: string, pinnedAt = '2026-12-22T11:00:00.000Z'): PinnedMessage {
  return {
    messageId,
    author: 'user',
    text: 'pinned text',
    createdAt: '2026-12-22T10:00:00.000Z',
    pinnedAt,
  };
}

describe('canPinMessage', () => {
  test('allows terminal user and assistant messages', () => {
    for (const role of ['user', 'assistant'] as const) {
      for (const status of ['completed', 'failed', 'cancelled'] as const) {
        expect(canPinMessage(message({ role, status }))).toBe(true);
      }
    }
  });

  test('rejects system, in-flight and local messages', () => {
    expect(canPinMessage(message({ role: 'system', status: 'completed' }))).toBe(false);
    for (const status of ['queued', 'sent', 'streaming'] as const) {
      expect(canPinMessage(message({ status }))).toBe(false);
      expect(canPinMessage(message({ role: 'assistant', status }))).toBe(false);
    }
    expect(canPinMessage(message({ id: 'local:abc', status: 'completed' }))).toBe(false);
  });
});

describe('reconcilePinnedMessages', () => {
  test('sets and clears pin fields from a full snapshot', () => {
    const pinned = message({
      id: 'msg_a',
      pinned: true,
      pinnedAt: '2026-12-22T11:00:00.000Z',
    });
    const stale = message({ id: 'msg_b', pinned: true, pinnedAt: 'old' });
    const untouched = message({ id: 'msg_c' });

    const next = reconcilePinnedMessages([pinned, stale, untouched], [pin('msg_a')]);

    expect(next[0]).toBe(pinned);
    expect(next[1]).toMatchObject({ id: 'msg_b', pinned: false, pinnedAt: null });
    expect(next[2]).toBe(untouched);
  });

  test('returns the same array when nothing changed', () => {
    const list = [message({ id: 'msg_a', pinned: true, pinnedAt: '2026-12-22T11:00:00.000Z' })];
    expect(reconcilePinnedMessages(list, [pin('msg_a')])).toBe(list);
  });

  test('handles cached messages without pin fields', () => {
    const legacy = message();
    delete (legacy as Partial<Message>).pinned;
    delete (legacy as Partial<Message>).pinnedAt;
    const next = reconcilePinnedMessages([legacy], []);
    expect(next[0]).toMatchObject({ pinned: false, pinnedAt: null });
  });
});
