import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Message } from '@openbot-mobile/contracts';
import { openDatabase } from '../src/db';
import { Logger } from '../src/logger';
import { createHost } from '../src/server';
import { Store } from '../src/store';
import {
  createAgent,
  getMessages,
  makeFakeOpencode,
  sendAndWait,
  sendMessage,
  setupHost,
  until,
  waitForMessage,
  WsClient,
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

const LONG_SLOW = `slow ${'word '.repeat(30)}`;

function assistantMessages(messages: Message[]): Message[] {
  return messages.filter((m) => m.role === 'assistant');
}

async function waitForAssistantCount(t: TestHost, agentId: string, count: number, timeout = 10000): Promise<Message[]> {
  return until(
    async () => {
      const { messages } = await getMessages(t, agentId, 'limit=200');
      const list = assistantMessages(messages);
      return list.length >= count ? list : null;
    },
    { timeout, label: `${count} assistant messages` },
  );
}

describe('stop and queue', () => {
  test('stops a streaming turn with the cancel notification', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t);
    const sent = await sendMessage(t, agent.id, LONG_SLOW);
    const userId = sent.json.message.id;

    const delta = await ws.waitFor(
      (e) => e.type === 'message.delta' && e.data.channel === 'text',
      'first text delta',
    );
    const assistantId = delta.data.messageId;
    expect(t.host.engine.getStatus(agent.id)).toBe('running');

    const stop = await t.api('POST', `/v1/agents/${agent.id}/stop`, { clearQueue: false });
    expect(stop.status).toBe(200);
    expect(stop.json.stopping).toBe(true);
    expect(stop.json.cleared).toBe(0);

    const assistant = await waitForMessage(t, agent.id, assistantId, ['cancelled']);
    expect(assistant.status).toBe('cancelled');
    expect(assistant.error).toBeNull();
    expect(assistant.completedAt).toBeTruthy();
    const user = await waitForMessage(t, agent.id, userId);
    expect(user.status).toBe('cancelled');
    expect(user.error).toBeNull();
    expect(await t.api('GET', `/v1/agents/${agent.id}/queue`)).toMatchObject({ json: { items: [] } });
    expect(t.host.engine.getStatus(agent.id)).toBe('idle');

    const stoppedEvent = ws.events.find(
      (e) => e.type === 'message.completed' && e.data.message.id === assistantId,
    );
    expect(stoppedEvent.data.message.status).toBe('cancelled');

    // Stopping an idle agent is a no-op.
    const idleStop = await t.api('POST', `/v1/agents/${agent.id}/stop`, {});
    expect(idleStop.json).toMatchObject({ ok: true, stopping: false, cleared: 0 });

    // The session remains usable for the next turn.
    const next = await sendAndWait(t, agent.id, 'after cancel');
    expect(next.assistant.status).toBe('completed');
  });

  test('queues messages, runs them in order, and lets queued items be cancelled', async () => {
    const t = await host({ maxConcurrentTurns: 1 });
    const ws = await t.ws();
    const agent = await createAgent(t);

    const first = await sendMessage(t, agent.id, LONG_SLOW);
    const firstUserId = first.json.message.id;
    await ws.waitFor((e) => e.type === 'message.delta' && e.data.channel === 'text', 'streaming started');

    const second = await sendMessage(t, agent.id, 'second message');
    const third = await sendMessage(t, agent.id, 'third message');

    const queueRes = await t.api('GET', `/v1/agents/${agent.id}/queue`);
    expect(queueRes.json.items).toHaveLength(2);
    expect(queueRes.json.items.map((i: any) => i.text)).toEqual(['second message', 'third message']);
    expect(queueRes.json.items[0].state).toBe('queued');
    const thirdQueueId = queueRes.json.items[1].id;

    // While the first turn runs, the queued user messages are still 'queued'.
    let msgs = (await getMessages(t, agent.id)).messages;
    expect(msgs.find((m) => m.id === second.json.message.id)!.status).toBe('queued');

    const removed = await t.api('DELETE', `/v1/queue/${thirdQueueId}`);
    expect(removed.status).toBe(200);
    expect((await t.api('DELETE', `/v1/queue/${thirdQueueId}`)).status).toBe(409);
    expect((await t.api('DELETE', '/v1/queue/q_missing')).status).toBe(404);

    const thirdUser = await waitForMessage(t, agent.id, third.json.message.id, ['cancelled']);
    expect(thirdUser.status).toBe('cancelled');

    await waitForMessage(t, agent.id, firstUserId, ['completed'], 12000);
    const secondUser = await waitForMessage(t, agent.id, second.json.message.id, ['completed'], 12000);
    expect(secondUser.status).toBe('completed');

    await until(
      async () => {
        const { messages } = await getMessages(t, agent.id, 'limit=200');
        const assistants = assistantMessages(messages);
        return assistants.length === 2 && assistants.every((m) => m.status === 'completed') ? true : null;
      },
      { timeout: 12000, label: 'both assistant turns completed' },
    );

    msgs = (await getMessages(t, agent.id, 'limit=200')).messages;
    // Order of creation: u1, a1, u2, u3 (queued+cancelled), then a2 when the second turn starts.
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'user', 'assistant']);
    const assistants = assistantMessages(msgs);
    expect((assistants[0]!.parts.find((p) => p.type === 'text') as any).text).toContain('Echo: slow');
    expect((assistants[1]!.parts.find((p) => p.type === 'text') as any).text).toBe('Echo: second message');
    // Third message was cancelled before running, so no assistant reply was created for it.
    expect(msgs[3]!.id).toBe(third.json.message.id);
    expect(msgs[3]!.status).toBe('cancelled');
    expect(msgs[3]!.completedAt).toBeTruthy();
    expect(msgs[4]!.status).toBe('completed');

    // Concurrency limit of 1: the second assistant message is created only after the first completed.
    const assistantCreated = ws.events.filter(
      (e) => e.type === 'message.created' && e.data.message.role === 'assistant',
    );
    expect(assistantCreated).toHaveLength(2);
    const firstCompleted = ws.events.find(
      (e) => e.type === 'message.completed' && e.data.message.id === assistantCreated[0]!.data.message.id,
    );
    expect(firstCompleted.seq).toBeLessThan(assistantCreated[1]!.seq);
    expect(ws.events.some((e) => e.type === 'queue.updated')).toBe(true);
    expect(t.host.engine.getStatus(agent.id)).toBe('idle');
  });

  test('clearQueue cancels queued messages when stopping', async () => {
    const t = await host({ maxConcurrentTurns: 1 });
    const ws = await t.ws();
    const agent = await createAgent(t);

    const first = await sendMessage(t, agent.id, LONG_SLOW);
    await ws.waitFor((e) => e.type === 'message.delta' && e.data.channel === 'text', 'streaming started');
    const b = await sendMessage(t, agent.id, 'beta message');
    const c = await sendMessage(t, agent.id, 'gamma message');

    const stop = await t.api('POST', `/v1/agents/${agent.id}/stop`, { clearQueue: true });
    expect(stop.status).toBe(200);
    expect(stop.json).toMatchObject({ ok: true, stopping: true, cleared: 2 });

    const bMsg = await waitForMessage(t, agent.id, b.json.message.id, ['cancelled']);
    const cMsg = await waitForMessage(t, agent.id, c.json.message.id, ['cancelled']);
    expect(bMsg.status).toBe('cancelled');
    expect(cMsg.status).toBe('cancelled');
    const aMsg = await waitForMessage(t, agent.id, first.json.message.id, ['cancelled']);
    expect(aMsg.status).toBe('cancelled');

    const queueRes = await t.api('GET', `/v1/agents/${agent.id}/queue`);
    expect(queueRes.json.items).toEqual([]);
    await until(() => t.host.engine.getStatus(agent.id) === 'idle', { label: 'engine idle' });
    expect(assistantMessages((await getMessages(t, agent.id)).messages)).toHaveLength(1);
  });

  test('runs turns for different agents concurrently up to the limit', async () => {
    const t = await host({ maxConcurrentTurns: 2 });
    const ws = await t.ws();
    const a = await createAgent(t, { name: 'A' });
    const b = await createAgent(t, { name: 'B' });

    const slow = await sendMessage(t, a.id, LONG_SLOW);
    await ws.waitFor((e) => e.type === 'message.delta' && e.agentId === a.id, 'A streaming');
    const quick = await sendMessage(t, b.id, 'quick');
    const bUser = await waitForMessage(t, b.id, quick.json.message.id);
    expect(bUser.status).toBe('completed');
    // A should still be running while B already finished.
    expect(t.host.engine.getStatus(a.id)).toBe('running');
    await waitForMessage(t, a.id, slow.json.message.id, ['completed'], 12000);
  });
});

describe('failures, retry and crash recovery', () => {
  test('records ACP errors and retries failed messages', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t);

    const sent = await sendMessage(t, agent.id, 'please fail now');
    const userId = sent.json.message.id;
    const assistantCompleted = await ws.waitFor(
      (e) => e.type === 'message.completed' && e.data.message.role === 'assistant' && e.data.message.status === 'failed',
      'assistant failure',
    );
    const assistant = assistantCompleted.data.message;
    expect(assistant.error).toBe('fake agent failure');
    const errorPart = assistant.parts.find((p: any) => p.type === 'error');
    expect(errorPart.message).toBe('fake agent failure');

    const user = await waitForMessage(t, agent.id, userId);
    expect(user.status).toBe('failed');
    expect(user.error).toBe('fake agent failure');

    const retry = await t.api('POST', `/v1/agents/${agent.id}/messages/${userId}/retry`);
    expect(retry.status).toBe(202);
    expect(retry.json.queued).toBe(true);
    expect(retry.json.duplicate).toBe(false);
    expect(retry.json.message.id).toBe(userId);

    await until(
      async () => {
        const { messages } = await getMessages(t, agent.id, 'limit=200');
        const assistants = assistantMessages(messages);
        return assistants.length === 2 && assistants.every((m) => m.status === 'failed') ? assistants : null;
      },
      { label: 'second assistant failure' },
    );
    const after = (await getMessages(t, agent.id, 'limit=200')).messages;
    expect(after).toHaveLength(3);
    expect(after[0]!.id).toBe(userId);
    expect(after[0]!.status).toBe('failed');

    const retryAssistant = await t.api('POST', `/v1/agents/${agent.id}/messages/${after[1]!.id}/retry`);
    expect(retryAssistant.status).toBe(400);
    expect(retryAssistant.json.error.code).toBe('invalid_request');

    const ok = await sendAndWait(t, agent.id, 'works now');
    expect(ok.user.status).toBe('completed');
    expect(ok.assistant.status).toBe('completed');
    const retryDone = await t.api('POST', `/v1/agents/${agent.id}/messages/${ok.user.id}/retry`);
    expect(retryDone.status).toBe(409);
    expect(retryDone.json.error.code).toBe('conflict');

    const missing = await t.api('POST', `/v1/agents/${agent.id}/messages/msg_missing/retry`);
    expect(missing.status).toBe(404);
  });

  test('recovers automatically when the agent process crashes mid-turn', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t);
    const sent = await sendMessage(t, agent.id, 'hello then crash');
    const failed = await ws.waitFor(
      (e) => e.type === 'message.completed' && e.data.message.role === 'assistant' && e.data.message.status === 'failed',
      'assistant failure after crash',
    );
    expect(failed.data.message.error).toContain('Agent process exited');
    const user = await waitForMessage(t, agent.id, sent.json.message.id);
    expect(user.status).toBe('failed');

    // The next turn spawns a fresh agent process and loads the previous session.
    const next = await sendAndWait(t, agent.id, 'recovered hello');
    expect(next.assistant.status).toBe('completed');
    expect((next.assistant.parts.find((p) => p.type === 'text') as any).text).toBe('Echo: recovered hello');
    expect(t.host.engine.getStatus(agent.id)).toBe('idle');
  });

  test('fails gracefully when the provider binary is missing', async () => {
    const t = await host({ providerCommand: '/nonexistent/opencode-cli-xyz' });
    const info = await t.api('GET', '/v1/info');
    expect(info.status).toBe(200);
    expect(info.json.provider.available).toBe(false);
    expect(info.json.provider.error).toContain('not found');

    const models = await t.api('GET', '/v1/providers/opencode/models');
    expect(models.status).toBe(200);
    expect(models.json.available).toBe(false);
    expect(models.json.error).toContain('not found');
    expect(models.json.models).toEqual([]);

    const agent = await createAgent(t);
    const sent = await sendMessage(t, agent.id, 'hello');
    const assistant = await waitForMessage(t, agent.id, sent.json.message.id).catch(() => null);
    expect(assistant).toBeTruthy();
    await until(
      async () => {
        const { messages } = await getMessages(t, agent.id, 'limit=200');
        const a = assistantMessages(messages)[0];
        return a && a.status === 'failed' ? a : null;
      },
      { label: 'assistant failure' },
    );
    const { messages } = await getMessages(t, agent.id, 'limit=200');
    expect(messages[1]!.status).toBe('failed');
    expect((messages[1]!.error ?? '').length).toBeGreaterThan(0);
    expect(messages[1]!.parts.some((p) => p.type === 'error')).toBe(true);
  });

  test('fails interrupted work cleanly on startup and allows retry', async () => {
    // Prepare a host data directory that looks like it crashed mid-turn.
    const dir = mkdtempSync(join(tmpdir(), 'openbot-recover-'));
    const dataDir = join(dir, 'data');
    const workspacesRoot = join(dir, 'agents');
    const workspace = join(workspacesRoot, 'crash-ws');
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    mkdirSync(workspace, { recursive: true, mode: 0o700 });
    const paths = { dataDir, workspacesRoot, logFile: join(dir, 'host.log') };
    const db = openDatabase(join(paths.dataDir, 'host.db'));
    const store = new Store(db);
    const agent = store.createAgent({
      id: 'ag_crashed',
      name: 'Crashed',
      emoji: '💥',
      color: '#EF4444',
      description: '',
      instructions: '',
      provider: 'opencode',
      model: null,
      effort: null,
      mode: null,
      approvalMode: 'ask',
      workspace,
      pinned: false,
    });
    const userMsg = store.createMessage({
      agentId: agent.id,
      role: 'user',
      status: 'sent',
      clientMessageId: 'before-crash',
    });
    store.createPart({ messageId: userMsg.id, type: 'text', payload: { text: 'are you there' } });
    const partial = store.createMessage({
      agentId: agent.id,
      role: 'assistant',
      status: 'streaming',
      sessionId: null,
    });
    store.createPart({ messageId: partial.id, type: 'text', payload: { text: 'partial answer' } });
    const item = store.enqueue({ agentId: agent.id, messageId: userMsg.id, text: 'are you there' });
    store.markQueueRunning(item.id);
    const approval = store.createApproval({
      agentId: agent.id,
      messageId: partial.id,
      toolCallId: 'call_pending',
      title: 'Pending tool',
      kind: 'execute',
      detail: { options: [] },
    });
    db.close();

    const wrapper = makeFakeOpencode(dir);
    const restored = createHost({
      paths,
      port: 0,
      providerCommand: wrapper,
      logger: new Logger({ level: 'silent' }),
    });
    const t2: TestHost = {
      host: restored,
      dir,
      dataDir,
      workspacesRoot,
      sockets: [],
      cleanup: async () => {
        await restored.stop();
        rmSync(dir, { recursive: true, force: true });
      },
      api: async (method, path, body, extra) => {
        const token = extra?.token === undefined ? restored.config.token : extra.token;
        const headers: Record<string, string> = { ...(extra?.headers ?? {}) };
        if (token) headers.authorization = `Bearer ${token}`;
        let payload: string | Uint8Array | ArrayBuffer | Blob | FormData | undefined;
        if (extra?.raw !== undefined) payload = extra.raw;
        else if (body !== undefined) {
          headers['content-type'] = 'application/json';
          payload = JSON.stringify(body);
        }
        const res = await fetch(`${restored.url}${path}`, { method, headers, body: payload });
        const text = await res.text();
        let json: any = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
        return { status: res.status, json, text, headers: res.headers };
      },
      ws: async () => {
        throw new Error('not implemented in recovery test');
      },
    };
    active.push(t2);

    const { messages } = await getMessages(t2, agent.id);
    expect(messages).toHaveLength(2);
    expect(messages[1]!.status).toBe('failed');
    expect(messages[1]!.error).toBe('Host restarted while generating');
    expect(messages[1]!.parts.some((p) => p.type === 'error')).toBe(true);
    expect(messages[0]!.status).toBe('failed');
    expect(messages[0]!.error).toBe('Host restarted while processing');

    const queue = await t2.api('GET', `/v1/agents/${agent.id}/queue`);
    expect(queue.json.items).toEqual([]);

    const approvals = await t2.api('GET', `/v1/approvals?status=all&agentId=${agent.id}`);
    expect(approvals.json.approvals[0]).toMatchObject({ id: approval.id, status: 'cancelled', decision: null });

    const events = await t2.api('GET', '/v1/events?since=0');
    const completed = events.json.events.find(
      (e: any) => e.type === 'message.completed' && e.data.message.id === partial.id,
    );
    expect(completed).toBeTruthy();
    const userFailed = events.json.events.find(
      (e: any) => e.type === 'message.completed' && e.data.message.id === userMsg.id,
    );
    expect(userFailed?.data.message.status).toBe('failed');
    expect(userFailed?.data.message.error).toBe('Host restarted while processing');

    // Retry the interrupted user message: it should run normally on the restored host.
    const retry = await t2.api('POST', `/v1/agents/${agent.id}/messages/${userMsg.id}/retry`);
    expect(retry.status).toBe(202);
    await until(
      async () => {
        const page = await getMessages(t2, agent.id, 'limit=200');
        const latest = page.messages[page.messages.length - 1]!;
        return latest.role === 'assistant' && latest.status === 'completed' ? latest : null;
      },
      { timeout: 8000, label: 'retried message completion' },
    );
    const finalMessages = (await getMessages(t2, agent.id, 'limit=200')).messages;
    expect(finalMessages).toHaveLength(3);
    expect(finalMessages[0]!.status).toBe('completed');
  });
});

describe('workspace files API', () => {
  test('browses, reads, writes, edits and deletes files inside the sandbox', async () => {
    const t = await host({ maxUploadBytes: 1024 });
    const agent = await createAgent(t);

    const rootList = await t.api('GET', `/v1/agents/${agent.id}/files`);
    expect(rootList.status).toBe(200);
    expect(rootList.json.path).toBe('');
    expect(rootList.json.entries.map((e: any) => e.name)).toContain('opencode.json');
    expect(rootList.json.entries.find((e: any) => e.name === 'opencode.json').type).toBe('file');

    const write = await t.api('PUT', `/v1/agents/${agent.id}/files/content`, {
      path: 'notes/hello.md',
      content: '# Hi',
    });
    expect(write.status).toBe(200);
    expect(write.json.file).toMatchObject({ path: 'notes/hello.md', name: 'hello.md', size: 4 });

    const read = await t.api('GET', `/v1/agents/${agent.id}/files/content?path=notes/hello.md`);
    expect(read.status).toBe(200);
    expect(read.text).toBe('# Hi');
    expect(read.headers.get('content-type')).toBe('text/markdown');
    expect(read.headers.get('x-content-type-options')).toBe('nosniff');
    expect(read.headers.get('content-disposition')).toContain('inline');

    const download = await t.api('GET', `/v1/agents/${agent.id}/files/content?path=notes/hello.md&download=1`);
    expect(download.headers.get('content-disposition')).toMatch(/^attachment;/);

    const sub = await t.api('GET', `/v1/agents/${agent.id}/files?path=notes`);
    expect(sub.json.path).toBe('notes');
    expect(sub.json.entries).toHaveLength(1);
    expect(sub.json.entries[0]).toMatchObject({ name: 'hello.md', path: 'notes/hello.md', type: 'file', size: 4 });

    const missingPathParam = await t.api('GET', `/v1/agents/${agent.id}/files/content`);
    expect(missingPathParam.status).toBe(400);
    const badWrite = await t.api('PUT', `/v1/agents/${agent.id}/files/content`, { path: 'x.md', content: 5 });
    expect(badWrite.status).toBe(400);
    const notFound = await t.api('GET', `/v1/agents/${agent.id}/files/content?path=missing.txt`);
    expect(notFound.status).toBe(404);
    const dirRead = await t.api('GET', `/v1/agents/${agent.id}/files/content?path=notes`);
    expect(dirRead.status).toBe(400);
    expect(dirRead.json.error.code).toBe('not_file');

    // Traversal attempts
    for (const path of ['../host.json', '../../data/host.json', '/etc/passwd', 'notes/../../host.json']) {
      const res = await t.api('GET', `/v1/agents/${agent.id}/files/content?path=${encodeURIComponent(path)}`);
      expect(res.status).toBe(400);
      expect(res.json.error.code).toBe('invalid_path');
    }
    const escapeWrite = await t.api('PUT', `/v1/agents/${agent.id}/files/content`, {
      path: '../escaped.md',
      content: 'nope',
    });
    expect(escapeWrite.status).toBe(400);
    const badList = await t.api('GET', `/v1/agents/${agent.id}/files?path=../`);
    expect(badList.status).toBe(400);

    const del = await t.api('DELETE', `/v1/agents/${agent.id}/files?path=notes/hello.md`);
    expect(del.status).toBe(200);
    expect((await t.api('GET', `/v1/agents/${agent.id}/files/content?path=notes/hello.md`)).status).toBe(404);
    const delMissing = await t.api('DELETE', `/v1/agents/${agent.id}/files`);
    expect(delMissing.status).toBe(400);
    const delEscape = await t.api('DELETE', `/v1/agents/${agent.id}/files?path=../host.json`);
    expect(delEscape.status).toBe(400);
  });

  test('refuses to follow symlinks inside the workspace', async () => {
    const t = await host();
    const agent = await createAgent(t);
    const secret = join(t.dir, 'secret.txt');
    writeFileSync(secret, 'top secret');
    symlinkSync(secret, join(agent.workspace, 'link.txt'));
    const res = await t.api('GET', `/v1/agents/${agent.id}/files/content?path=link.txt`);
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe('invalid_path');
    const list = await t.api('GET', `/v1/agents/${agent.id}/files`);
    expect(list.json.entries.map((e: any) => e.name)).not.toContain('link.txt');
  });

  test('uploads raw and multipart files with unique names and enforces size limits', async () => {
    const t = await host({ maxUploadBytes: 1024 });
    const agent = await createAgent(t);

    const raw = await t.api('POST', `/v1/agents/${agent.id}/files/upload?name=test.txt`, undefined, {
      raw: 'raw data',
      headers: { 'content-type': 'text/plain' },
    });
    expect(raw.status).toBe(201);
    expect(raw.json.file).toEqual({ path: 'test.txt', name: 'test.txt', mime: 'text/plain', size: 8 });

    const dup = await t.api('POST', `/v1/agents/${agent.id}/files/upload`, undefined, {
      raw: 'more',
      headers: { 'content-type': 'text/plain', 'x-file-name': 'test.txt' },
    });
    expect(dup.status).toBe(201);
    expect(dup.json.file.name).toBe('test-1.txt');

    const form = new FormData();
    form.append('path', 'uploads');
    form.append('file', new File(['binary-ish'], 'pic.png', { type: 'image/png' }));
    const res = await fetch(`${t.host.url}/v1/agents/${agent.id}/files/upload`, {
      method: 'POST',
      headers: { authorization: `Bearer ${t.host.config.token}` },
      body: form,
    });
    const json: any = await res.json();
    expect(res.status).toBe(201);
    expect(json.file).toMatchObject({ path: 'uploads/pic.png', name: 'pic.png', mime: 'image/png', size: 10 });

    const readBack = await t.api('GET', `/v1/agents/${agent.id}/files/content?path=uploads/pic.png`);
    expect(readBack.status).toBe(200);
    expect(readBack.text).toBe('binary-ish');

    const tooBig = await t.api('POST', `/v1/agents/${agent.id}/files/upload?name=big.bin`, undefined, {
      raw: new Uint8Array(2048),
      headers: { 'content-type': 'application/octet-stream' },
    });
    expect(tooBig.status).toBe(413);
    expect(tooBig.json.error.code).toBe('too_large');

    const escape = await t.api('POST', `/v1/agents/${agent.id}/files/upload?name=x.txt&path=../`, undefined, {
      raw: 'data',
      headers: { 'content-type': 'text/plain' },
    });
    expect(escape.status).toBe(400);
    expect(escape.json.error.code).toBe('invalid_path');
  });
});

describe('WebSocket and events', () => {
  test('rejects bad WebSocket tokens', async () => {
    const t = await host();
    const result = await new Promise<string>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${t.host.port}/v1/ws?token=wrong-token`);
      let settled = false;
      const finish = (value: string) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      ws.addEventListener('open', () => {
        ws.close();
        finish('open');
      });
      ws.addEventListener('error', () => finish('rejected'));
      ws.addEventListener('close', () => finish('rejected'));
      setTimeout(() => finish('timeout'), 2000);
    });
    expect(result).toBe('rejected');
  });

  test('streams events, sends hello, answers ping and accepts header auth', async () => {
    const t = await host();
    const ws = await t.ws(undefined, { viaHeader: true });
    const hello = await ws.waitFor((e) => e.type === 'hello', 'hello');
    expect(hello.seq).toBeUndefined();
    expect(hello.data).toMatchObject({
      hostId: t.host.config.hostId,
      name: t.host.config.name,
      apiVersion: 1,
    });
    expect(hello.data.serverTime).toBeTruthy();

    ws.socket.send(JSON.stringify({ type: 'ping' }));
    await until(() => ws.pongs === 1, { label: 'pong' });

    const agent = await createAgent(t, { name: 'WsAgent' });
    const ev = await ws.waitFor((e) => e.type === 'agent.created' && e.data.agent.id === agent.id, 'agent.created');
    expect(typeof ev.seq).toBe('number');
    expect(ev.agentId).toBe(agent.id);
    // Sequence numbers are monotonic across events on the socket.
    const seqs = ws.events.filter((e) => typeof e.seq === 'number').map((e) => e.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);

    // Cursor-based event replay via REST
    const before = await t.api('GET', '/v1/events?since=0');
    const lastSeq = before.json.lastSeq;
    expect(lastSeq).toBeGreaterThanOrEqual(ev.seq);
    expect(before.json.events.some((e: any) => e.type === 'agent.created' && e.data.agent.id === agent.id)).toBe(true);

    await createAgent(t, { name: 'Second' });
    const replay = await t.api('GET', `/v1/events?since=${lastSeq}`);
    expect(replay.json.events.every((e: any) => e.seq > lastSeq)).toBe(true);
    expect(replay.json.events.some((e: any) => e.type === 'agent.created' && e.data.agent.name === 'Second')).toBe(true);
    expect(replay.json.events.some((e: any) => e.data?.agent?.name === 'WsAgent')).toBe(false);

    const badSince = await t.api('GET', '/v1/events?since=nope');
    expect(badSince.status).toBe(400);
  });

  test('pushes a fresh agent status snapshot on every WebSocket connect', async () => {
    const t = await host();
    const agent = await createAgent(t, { name: 'SnapshotAgent' });
    const ws = await t.ws();
    const snapshot = await ws.waitFor(
      (e) => e.type === 'agent.status' && e.agentId === agent.id,
      'agent.status snapshot',
    );
    expect(snapshot.data).toEqual({ status: 'idle', activeMessageId: null });
    expect(typeof snapshot.seq).toBe('number');
  });
});

describe('provider models', () => {
  test('probes models, efforts, modes and defaults from ACP config options', async () => {
    const t = await host();
    const res = await t.api('GET', '/v1/providers/opencode/models');
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      provider: 'opencode',
      available: true,
      defaultModel: 'fake/model-a',
      defaultEffort: 'default',
      defaultMode: 'build',
    });
    expect(res.json.models).toEqual([
      { value: 'fake/model-a', name: 'Fake Model A' },
      { value: 'fake/model-b', name: 'Fake Model B' },
    ]);
    expect(res.json.efforts).toEqual(['default', 'low', 'high', 'max']);
    expect(res.json.modes).toEqual(['build', 'plan']);
  });
});
