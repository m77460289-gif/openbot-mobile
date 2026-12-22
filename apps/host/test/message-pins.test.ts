import { afterEach, describe, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MESSAGE_PINS_LIMIT, type Message, type MessageRole, type MessageStatus } from '@openbot-mobile/contracts';
import { openDatabase, schemaVersion } from '../src/db';
import {
  createAgent,
  getMessages,
  sendAndWait,
  setupHost,
  type TestHost,
} from './helpers';

let active: TestHost[] = [];

async function host(options: Parameters<typeof setupHost>[0] = {}): Promise<TestHost> {
  const t = await setupHost(options);
  active.push(t);
  return t;
}

afterEach(async () => {
  for (const t of active.splice(0)) {
    await t.cleanup();
  }
});

async function pin(
  t: TestHost,
  agentId: string,
  messageId: string,
  pinned = true,
): Promise<{ status: number; json: any }> {
  const res = await t.api('POST', `/v1/agents/${agentId}/pins`, { messageId, pinned });
  return { status: res.status, json: res.json };
}

async function listPins(t: TestHost, agentId: string): Promise<{ status: number; json: any }> {
  const res = await t.api('GET', `/v1/agents/${agentId}/pins`);
  return { status: res.status, json: res.json };
}

function createStoredMessage(
  t: TestHost,
  agentId: string,
  role: MessageRole,
  status: MessageStatus,
  text?: string,
): Message {
  const message = t.host.store.createMessage({ agentId, role, status });
  if (text) {
    t.host.store.createPart({ messageId: message.id, type: 'text', payload: { text } });
  }
  return t.host.store.getMessage(message.id)!;
}

async function pinEvents(t: TestHost): Promise<any[]> {
  const res = await t.api('GET', '/v1/events?since=0&limit=1000');
  return res.json.events.filter((event: any) => event.type === 'message-pins-changed');
}

describe('message pins', () => {
  test('pins and unpins idempotently, exposes snapshots and emits ordered events', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t);
    const { user, assistant } = await sendAndWait(t, agent.id, 'pin me');

    const first = await pin(t, agent.id, user.id);
    expect(first.status).toBe(200);
    expect(first.json.agentId).toBe(agent.id);
    expect(first.json.pins).toHaveLength(1);
    expect(first.json.pins[0]).toMatchObject({
      messageId: user.id,
      author: 'user',
      text: 'pin me',
      createdAt: user.createdAt,
    });
    expect(first.json.pins[0].pinnedAt).toBeTruthy();

    const live = await ws.waitFor(
      (event) => event.type === 'message-pins-changed' && event.agentId === agent.id,
      'live pin event',
    );
    expect(live.data.pins).toHaveLength(1);

    const listed = await listPins(t, agent.id);
    expect(listed.status).toBe(200);
    expect(listed.json).toEqual(first.json);

    let messages = (await getMessages(t, agent.id, 'limit=200')).messages;
    expect(messages.find((m) => m.id === user.id)!.pinned).toBe(true);
    expect(messages.find((m) => m.id === user.id)!.pinnedAt).toBe(first.json.pins[0].pinnedAt);
    expect(messages.find((m) => m.id === assistant.id)!.pinned).toBe(false);

    const repeat = await pin(t, agent.id, user.id);
    expect(repeat.status).toBe(200);
    expect(repeat.json).toEqual(first.json);
    expect(await pinEvents(t)).toHaveLength(1);

    const second = await pin(t, agent.id, assistant.id);
    expect(second.status).toBe(200);
    expect(second.json.pins.map((p: any) => p.messageId)).toEqual([assistant.id, user.id]);
    expect(second.json.pins[0].author).toBe('assistant');

    const unpin = await pin(t, agent.id, user.id, false);
    expect(unpin.status).toBe(200);
    expect(unpin.json.pins.map((p: any) => p.messageId)).toEqual([assistant.id]);
    messages = (await getMessages(t, agent.id, 'limit=200')).messages;
    expect(messages.find((m) => m.id === user.id)!.pinned).toBe(false);

    const unpinAgain = await pin(t, agent.id, user.id, false);
    expect(unpinAgain.status).toBe(200);
    expect(unpinAgain.json).toEqual(unpin.json);

    const events = await pinEvents(t);
    expect(events).toHaveLength(3);
    expect(events.map((event) => event.data.pins.length)).toEqual([1, 2, 1]);
    expect(events.every((event) => event.agentId === agent.id)).toBe(true);
  });

  test('truncates text and falls back to attachment names', async () => {
    const t = await host();
    const agent = await createAgent(t);

    writeFileSync(join(agent.workspace, 'note.txt'), 'attachment body');
    const withFile = await sendAndWait(t, agent.id, '', {
      attachments: [{ path: 'note.txt', name: 'note.txt', mime: 'text/plain' }],
    });
    const filePin = await pin(t, agent.id, withFile.user.id);
    expect(filePin.status).toBe(200);
    expect(filePin.json.pins[0].text).toBe('note.txt');

    const longText = `  ${'x'.repeat(1200)}  `;
    const withLongText = await sendAndWait(t, agent.id, longText);
    const longPin = await pin(t, agent.id, withLongText.user.id);
    expect(longPin.status).toBe(200);
    expect(longPin.json.pins[0].text).toHaveLength(1000);
    expect(longPin.json.pins[0].text).toBe('x'.repeat(1000));
  });

  test('rejects missing, system, in-flight and foreign messages', async () => {
    const t = await host();
    const agent = await createAgent(t);
    const other = await createAgent(t, { name: 'Other' });

    for (const role of ['system'] as const) {
      const message = createStoredMessage(t, agent.id, role, 'completed', 'system');
      expect((await pin(t, agent.id, message.id)).status).toBe(404);
    }
    for (const status of ['queued', 'sent', 'streaming'] as const) {
      const user = createStoredMessage(t, agent.id, 'user', status, 'user');
      const assistant = createStoredMessage(t, agent.id, 'assistant', status, 'assistant');
      expect((await pin(t, agent.id, user.id)).status).toBe(404);
      expect((await pin(t, agent.id, assistant.id)).status).toBe(404);
    }

    expect((await pin(t, agent.id, 'msg_missing')).status).toBe(404);
    const foreign = createStoredMessage(t, other.id, 'user', 'completed', 'foreign');
    expect((await pin(t, agent.id, foreign.id)).status).toBe(404);

    const noId = await t.api('POST', `/v1/agents/${agent.id}/pins`, { pinned: true });
    expect(noId.status).toBe(400);
    const badPinned = await t.api('POST', `/v1/agents/${agent.id}/pins`, { messageId: foreign.id, pinned: 'yes' });
    expect(badPinned.status).toBe(400);
    expect((await t.api('POST', '/v1/agents/ag_missing/pins', { messageId: 'x', pinned: true })).status).toBe(404);

    expect((await pin(t, agent.id, 'msg_missing', false)).status).toBe(200);
    expect((await listPins(t, agent.id)).json.pins).toEqual([]);

    // Unpinning through the wrong agent must not touch the owner's pin.
    expect((await pin(t, other.id, foreign.id)).status).toBe(200);
    expect((await pin(t, agent.id, foreign.id, false)).status).toBe(200);
    expect((await listPins(t, other.id)).json.pins.map((p: any) => p.messageId)).toEqual([foreign.id]);
  });

  test('enforces the 50-pin limit and keeps idempotent pins working at the limit', async () => {
    const t = await host();
    const agent = await createAgent(t);
    const messages = Array.from({ length: MESSAGE_PINS_LIMIT + 1 }, (_, index) =>
      createStoredMessage(t, agent.id, 'user', 'completed', `message ${index}`),
    );

    for (const message of messages.slice(0, MESSAGE_PINS_LIMIT)) {
      expect((await pin(t, agent.id, message.id)).status).toBe(200);
    }
    const before = (await pinEvents(t)).length;
    const overflow = await pin(t, agent.id, messages[MESSAGE_PINS_LIMIT]!.id);
    expect(overflow.status).toBe(409);
    expect(overflow.json.error.code).toBe('limit');
    expect((await pinEvents(t)).length).toBe(before);

    const repeat = await pin(t, agent.id, messages[0]!.id);
    expect(repeat.status).toBe(200);
    expect(repeat.json.pins).toHaveLength(MESSAGE_PINS_LIMIT);

    expect((await pin(t, agent.id, messages[0]!.id, false)).status).toBe(200);
    const last = await pin(t, agent.id, messages[MESSAGE_PINS_LIMIT]!.id);
    expect(last.status).toBe(200);
    expect(last.json.pins).toHaveLength(MESSAGE_PINS_LIMIT);
    expect(last.json.pins.some((p: any) => p.messageId === messages[MESSAGE_PINS_LIMIT]!.id)).toBe(true);
  });

  test('retrying a pinned failed message clears its pin and emits a snapshot', async () => {
    const t = await host();
    const agent = await createAgent(t);
    const failed = createStoredMessage(t, agent.id, 'user', 'failed', 'retry this');
    expect((await pin(t, agent.id, failed.id)).status).toBe(200);

    const retry = await t.api('POST', `/v1/agents/${agent.id}/messages/${failed.id}/retry`);
    expect(retry.status).toBe(202);
    expect(retry.json.message.pinned).toBe(false);

    const pins = await listPins(t, agent.id);
    expect(pins.json.pins).toEqual([]);
    const events = await pinEvents(t);
    expect(events).toHaveLength(2);
    expect(events[1].data.pins).toEqual([]);

    const message = (await getMessages(t, agent.id, 'limit=200')).messages.find((m) => m.id === failed.id)!;
    expect(message.pinned).toBe(false);
    expect(message.pinnedAt).toBeNull();
  });

  test('agent deletion cascades message pins', async () => {
    const t = await host();
    const agent = await createAgent(t);
    const message = createStoredMessage(t, agent.id, 'user', 'completed', 'temporary');
    expect((await pin(t, agent.id, message.id)).status).toBe(200);

    expect((await t.api('DELETE', `/v1/agents/${agent.id}`)).status).toBe(200);
    expect((await listPins(t, agent.id)).status).toBe(404);
    expect(t.host.store.listPinnedMessages(agent.id)).toEqual([]);
  });
});

describe('database migration', () => {
  test('adds pinned_at at schema version 2', () => {
    const db = openDatabase(':memory:');
    try {
      expect(schemaVersion(db)).toBe(2);
      const columns = db.query('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
      expect(columns.some((column) => column.name === 'pinned_at')).toBe(true);
    } finally {
      db.close();
    }
  });
});
