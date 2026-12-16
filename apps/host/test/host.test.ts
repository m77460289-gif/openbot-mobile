import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createAgent,
  getMessages,
  sendAndWait,
  sendMessage,
  setupHost,
  until,
  waitForMessage,
  type TestHost,
} from './helpers';

let active: TestHost | null = null;

async function host(options: Parameters<typeof setupHost>[0] = {}): Promise<TestHost> {
  const t = await setupHost(options);
  active = t;
  return t;
}

afterEach(async () => {
  if (active) {
    const t = active;
    active = null;
    await t.cleanup();
  }
});

function readOpencodeJson(workspace: string): any {
  return JSON.parse(readFileSync(join(workspace, 'opencode.json'), 'utf8'));
}

describe('health, auth and info', () => {
  test('health is public; API requires the bearer token', async () => {
    const t = await host({ maxUploadBytes: 1024 });
    const health = await t.api('GET', '/v1/health', undefined, { token: null });
    expect(health.status).toBe(200);
    expect(health.json.ok).toBe(true);
    expect(health.json.apiVersion).toBe(1);
    expect(health.text).not.toContain(t.host.config.token);

    const missing = await t.api('GET', '/v1/agents', undefined, { token: null });
    expect(missing.status).toBe(401);
    expect(missing.json.error.code).toBe('unauthorized');

    const wrong = await t.api('GET', '/v1/agents', undefined, { token: 'not-the-token' });
    expect(wrong.status).toBe(401);

    const ok = await t.api('GET', '/v1/agents');
    expect(ok.status).toBe(200);
    expect(ok.json.agents).toEqual([]);
  });

  test('info reports provider availability and limits', async () => {
    const t = await host({ maxUploadBytes: 1234 });
    const info = await t.api('GET', '/v1/info');
    expect(info.status).toBe(200);
    expect(info.json.apiVersion).toBe(1);
    expect(info.json.hostId).toBe(t.host.config.hostId);
    expect(info.json.provider).toMatchObject({
      id: 'opencode',
      available: true,
      version: '1.2.3',
    });
    expect(info.json.limits).toEqual({ maxUploadBytes: 1234, maxConcurrentTurns: 2 });
  });

  test('CORS preflight is answered without auth and unknown routes are 404', async () => {
    const t = await host();
    const preflight = await t.api('OPTIONS', '/v1/agents', undefined, { token: null });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*');
    const missing = await t.api('GET', '/v1/nope');
    expect(missing.status).toBe(404);
    expect(missing.json.error.code).toBe('not_found');
  });

  test('serves only on loopback', async () => {
    const t = await host();
    expect(t.host.config.host).toBe('127.0.0.1');
    expect(t.host.url.startsWith('http://127.0.0.1:')).toBe(true);
  });
});

describe('agents CRUD', () => {
  test('creates an agent with defaults, workspace and ask permissions', async () => {
    const t = await host();
    const res = await t.api('POST', '/v1/agents', { name: '  Coder  ' });
    expect(res.status).toBe(201);
    const agent = res.json.agent;
    expect(agent.name).toBe('Coder');
    expect(agent.emoji).toBe('🤖');
    expect(agent.color).toBe('#6D5DF6');
    expect(agent.provider).toBe('opencode');
    expect(agent.approvalMode).toBe('ask');
    expect(agent.model).toBeNull();
    expect(agent.pinned).toBe(false);
    expect(agent.archived).toBe(false);
    expect(agent.id.startsWith('ag_')).toBe(true);
    expect(agent.workspaceName).toBe(agent.id);
    expect(agent.workspace).toBe(join(t.workspacesRoot, agent.id));
    expect(existsSync(agent.workspace)).toBe(true);

    const config = readOpencodeJson(agent.workspace);
    expect(config.permissions).toHaveLength(4);
    const actions = config.permissions.map((p: any) => p.action).sort();
    expect(actions).toEqual(['edit', 'shell', 'webfetch', 'websearch']);
    expect(config.permissions.every((p: any) => p.effect === 'ask' && p.resource === '*')).toBe(true);
  });

  test('auto approval mode writes permissive config and validates workspaceName', async () => {
    const t = await host();
    const res = await t.api('POST', '/v1/agents', {
      name: 'Auto',
      emoji: '⚡',
      color: '#22C55E',
      description: 'Fast helper',
      instructions: 'Be brief.',
      approvalMode: 'auto',
      pinned: true,
      workspaceName: 'my-workspace',
      model: 'fake/model-b',
      effort: 'high',
      mode: 'plan',
    });
    expect(res.status).toBe(201);
    const agent = res.json.agent;
    expect(agent.workspaceName).toBe('my-workspace');
    expect(agent.workspace).toBe(join(t.workspacesRoot, 'my-workspace'));
    expect(agent).toMatchObject({
      emoji: '⚡',
      color: '#22C55E',
      description: 'Fast helper',
      instructions: 'Be brief.',
      approvalMode: 'auto',
      pinned: true,
      model: 'fake/model-b',
      effort: 'high',
      mode: 'plan',
    });
    expect(readOpencodeJson(agent.workspace).permissions).toEqual([]);

    const duplicate = await t.api('POST', '/v1/agents', { name: 'Other', workspaceName: 'my-workspace' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.json.error.code).toBe('workspace_taken');
  });

  test('rejects invalid agent payloads', async () => {
    const t = await host();
    const cases: Array<Record<string, unknown>> = [
      { name: '' },
      { name: 'x'.repeat(81) },
      { name: 'A', color: 'red' },
      { name: 'A', color: '#12345' },
      { name: 'A', emoji: 'x'.repeat(30) },
      { name: 'A', effort: 'turbo' },
      { name: 'A', mode: 'hack' },
      { name: 'A', approvalMode: 'yolo' },
      { name: 'A', provider: 'claude' },
      { name: 'A', workspaceName: '../evil' },
      { name: 'A', workspaceName: 'has space' },
      { name: 'A', description: 'd'.repeat(501) },
      { name: 'A', pinned: 'yes' },
    ];
    for (const body of cases) {
      const res = await t.api('POST', '/v1/agents', body);
      expect(res.status).toBe(400);
      expect(res.json.error.code).toBeDefined();
    }
    // ensure nothing was created
    const list = await t.api('GET', '/v1/agents');
    expect(list.json.agents).toEqual([]);
  });

  test('patches agent fields and rewrites permissions when approval mode changes', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t, { name: 'Original' });

    const patch = await t.api('PATCH', `/v1/agents/${agent.id}`, {
      name: 'Renamed',
      emoji: '🧠',
      color: '#F59E0B',
      description: 'Updated',
      instructions: 'Always answer in Persian.',
      pinned: true,
      model: 'fake/model-b',
      effort: 'max',
      mode: 'build',
      approvalMode: 'auto',
    });
    expect(patch.status).toBe(200);
    expect(patch.json.agent).toMatchObject({
      name: 'Renamed',
      emoji: '🧠',
      color: '#F59E0B',
      description: 'Updated',
      instructions: 'Always answer in Persian.',
      pinned: true,
      model: 'fake/model-b',
      effort: 'max',
      mode: 'build',
      approvalMode: 'auto',
    });
    expect(readOpencodeJson(agent.workspace).permissions).toEqual([]);
    const ev = await ws.waitFor((e) => e.type === 'agent.updated' && e.data.agent.id === agent.id, 'agent.updated');
    expect(ev.data.agent.name).toBe('Renamed');

    const back = await t.api('PATCH', `/v1/agents/${agent.id}`, { approvalMode: 'ask' });
    expect(back.status).toBe(200);
    expect(back.json.agent.approvalMode).toBe('ask');
    expect(readOpencodeJson(agent.workspace).permissions).toHaveLength(4);

    const cannotMove = await t.api('PATCH', `/v1/agents/${agent.id}`, { workspaceName: 'elsewhere' });
    expect(cannotMove.status).toBe(400);
    expect(cannotMove.json.error.code).toBe('workspace_cannot_be_changed');

    const cannotSwitchProvider = await t.api('PATCH', `/v1/agents/${agent.id}`, { provider: 'codex' });
    expect(cannotSwitchProvider.status).toBe(400);
    expect(cannotSwitchProvider.json.error.code).toBe('unsupported_provider');

    const badColor = await t.api('PATCH', `/v1/agents/${agent.id}`, { color: 'blue' });
    expect(badColor.status).toBe(400);

    const missing = await t.api('PATCH', '/v1/agents/ag_missing', { name: 'X' });
    expect(missing.status).toBe(404);
  });

  test('lists pinned agents first, archives, and deletes with optional files', async () => {
    const t = await host();
    const ws = await t.ws();
    const a = await createAgent(t, { name: 'A' });
    const b = await createAgent(t, { name: 'B' });
    const c = await createAgent(t, { name: 'C' });

    await t.api('PATCH', `/v1/agents/${c.id}`, { pinned: true });
    let list = await t.api('GET', '/v1/agents');
    expect(list.json.agents.map((x: any) => x.id)).toEqual([c.id, a.id, b.id]);

    await t.api('PATCH', `/v1/agents/${b.id}`, { archived: true });
    list = await t.api('GET', '/v1/agents');
    expect(list.json.agents.map((x: any) => x.id)).toEqual([c.id, a.id]);
    list = await t.api('GET', '/v1/agents?includeArchived=1');
    expect(list.json.agents.map((x: any) => x.id)).toEqual([c.id, a.id, b.id]);

    const del = await t.api('DELETE', `/v1/agents/${a.id}`);
    expect(del.status).toBe(200);
    expect((await t.api('GET', `/v1/agents/${a.id}`)).status).toBe(404);
    expect(existsSync(a.workspace)).toBe(true);
    const ev = await ws.waitFor((e) => e.type === 'agent.deleted' && e.data.id === a.id, 'agent.deleted');
    expect(ev.data.deleteFiles).toBe(false);

    const delFiles = await t.api('DELETE', `/v1/agents/${c.id}?deleteFiles=1`);
    expect(delFiles.status).toBe(200);
    expect(existsSync(c.workspace)).toBe(false);

    const missing = await t.api('DELETE', '/v1/agents/ag_missing');
    expect(missing.status).toBe(404);
  });
});

describe('messaging and streaming', () => {
  test('sends a message, streams parts, and persists the completed turn', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t);

    const sent = await t.api('POST', `/v1/agents/${agent.id}/messages`, {
      clientMessageId: 'client-1',
      text: 'hello world',
    });
    expect(sent.status).toBe(202);
    expect(sent.json.queued).toBe(true);
    expect(sent.json.duplicate).toBe(false);
    expect(sent.json.message.role).toBe('user');
    expect(sent.json.message.clientMessageId).toBe('client-1');
    expect(sent.json.message.parts[0]).toMatchObject({ type: 'text', text: 'hello world' });

    const assistantCompleted = await ws.waitFor(
      (e) => e.type === 'message.completed' && e.data.message.role === 'assistant',
      'assistant message.completed',
    );
    const assistantId = assistantCompleted.data.message.id;

    const { messages } = await getMessages(t, agent.id);
    expect(messages).toHaveLength(2);
    const [user, assistant] = messages as [any, any];
    expect(user.id).toBe(sent.json.message.id);
    expect(user.status).toBe('completed');
    expect(user.completedAt).toBeTruthy();
    expect(assistant.id).toBe(assistantId);
    expect(assistant.role).toBe('assistant');
    expect(assistant.status).toBe('completed');
    expect(assistant.error).toBeNull();
    expect(assistant.sessionId).toMatch(/^fake_ses_/);
    expect(assistant.completedAt).toBeTruthy();

    const textPart = assistant.parts.find((p: any) => p.type === 'text');
    expect(textPart.text).toBe('Echo: hello world');
    const thinking = assistant.parts.find((p: any) => p.type === 'thinking');
    expect(thinking.text).toBe('Thinking… ');
    const toolCall = assistant.parts.find((p: any) => p.type === 'tool_call');
    expect(toolCall).toMatchObject({
      toolCallId: expect.stringMatching(/^call_/),
      name: 'bash',
      title: 'Run echo command',
      kind: 'execute',
      status: 'completed',
      rawInput: { command: 'echo hi' },
      rawOutput: 'hi\n',
    });
    expect(toolCall.locations[0].path.endsWith('hello.txt')).toBe(true);

    expect(assistant.usage).toMatchObject({
      inputTokens: 11,
      outputTokens: 22,
      totalTokens: 33,
      stopReason: 'end_turn',
      used: 120,
      size: 100000,
      cost: { amount: 0.002, currency: 'USD' },
    });

    // WebSocket events
    const createdAt = ws.events.filter((e) => e.type === 'message.created').map((e) => e.data.message.id);
    expect(createdAt).toContain(user.id);
    expect(createdAt).toContain(assistant.id);
    const deltas = ws.events.filter(
      (e) => e.type === 'message.delta' && e.data.messageId === assistant.id && e.data.channel === 'text',
    );
    expect(deltas.map((e) => e.data.delta).join('')).toBe('Echo: hello world');
    const thoughtDeltas = ws.events.filter(
      (e) => e.type === 'message.delta' && e.data.messageId === assistant.id && e.data.channel === 'thinking',
    );
    expect(thoughtDeltas.map((e) => e.data.delta).join('')).toBe('Thinking… ');
    const partCreated = ws.events.filter(
      (e) => e.type === 'part.created' && e.data.messageId === assistant.id,
    );
    expect(partCreated.some((e) => e.data.part.type === 'text')).toBe(true);
    expect(partCreated.some((e) => e.data.part.type === 'tool_call')).toBe(true);
    const toolUpdates = ws.events.filter(
      (e) => e.type === 'part.updated' && e.data.messageId === assistant.id && e.data.part.type === 'tool_call',
    );
    expect(toolUpdates.length).toBeGreaterThanOrEqual(1);
    expect(toolUpdates[toolUpdates.length - 1].data.part.status).toBe('completed');

    // Events carry seq/ts/agentId
    const completedEvent = ws.events.find((e) => e.type === 'message.completed' && e.data.message.id === assistant.id);
    expect(typeof completedEvent.seq).toBe('number');
    expect(completedEvent.agentId).toBe(agent.id);
    expect(typeof completedEvent.ts).toBe('string');
  });

  test('is idempotent on clientMessageId and validates input', async () => {
    const t = await host();
    const agent = await createAgent(t);
    const first = await t.api('POST', `/v1/agents/${agent.id}/messages`, {
      clientMessageId: 'same-id',
      text: 'once',
    });
    expect(first.status).toBe(202);
    const second = await t.api('POST', `/v1/agents/${agent.id}/messages`, {
      clientMessageId: 'same-id',
      text: 'once',
    });
    expect(second.status).toBe(200);
    expect(second.json.duplicate).toBe(true);
    expect(second.json.message.id).toBe(first.json.message.id);

    await waitForMessage(t, agent.id, first.json.message.id);
    // Give the fake agent a moment; a duplicate must not start a second turn.
    await Bun.sleep(80);
    const { messages } = await getMessages(t, agent.id);
    expect(messages).toHaveLength(2);

    const noClientId = await t.api('POST', `/v1/agents/${agent.id}/messages`, { text: 'x' });
    expect(noClientId.status).toBe(400);
    const empty = await t.api('POST', `/v1/agents/${agent.id}/messages`, { clientMessageId: 'c2', text: '   ' });
    expect(empty.status).toBe(400);
    const tooLong = await t.api('POST', `/v1/agents/${agent.id}/messages`, {
      clientMessageId: 'c3',
      text: 'x'.repeat(100_001),
    });
    expect(tooLong.status).toBe(400);
    const noAgent = await t.api('POST', '/v1/agents/ag_nope/messages', { clientMessageId: 'c4', text: 'hi' });
    expect(noAgent.status).toBe(404);
    const badJson = await t.api('POST', `/v1/agents/${agent.id}/messages`, undefined, {
      raw: '{bad json',
      headers: { 'content-type': 'application/json' },
    });
    expect(badJson.status).toBe(400);
    expect(badJson.json.error.code).toBe('invalid_json');
  });

  test('paginates messages with before cursor', async () => {
    const t = await host();
    const agent = await createAgent(t);
    for (const text of ['one', 'two', 'three']) {
      const { json } = await sendMessage(t, agent.id, text);
      await waitForMessage(t, agent.id, json.message.id);
      const { messages } = await getMessages(t, agent.id, 'limit=200');
      const idx = messages.findIndex((m) => m.id === json.message.id);
      await waitForMessage(t, agent.id, messages[idx + 1]!.id);
    }
    const page1 = await getMessages(t, agent.id, 'limit=2');
    expect(page1.messages).toHaveLength(2);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBeTruthy();
    expect(page1.messages[1]!.role).toBe('assistant');
    expect((page1.messages[1]!.parts.find((p) => p.type === 'text') as any).text).toContain('three');

    const page2 = await getMessages(t, agent.id, `limit=2&before=${page1.nextCursor}`);
    expect(page2.messages).toHaveLength(2);
    expect(page2.hasMore).toBe(true);
    const page3 = await getMessages(t, agent.id, `limit=2&before=${page2.nextCursor}`);
    expect(page3.messages).toHaveLength(2);
    expect(page3.hasMore).toBe(false);
    expect(page3.nextCursor).toBeNull();

    const all = [...page3.messages, ...page2.messages, ...page1.messages];
    expect(all.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user', 'assistant']);
    const bad = await t.api('GET', `/v1/agents/${agent.id}/messages?before=abc`);
    expect(bad.status).toBe(400);
  });

  test('includes agent instructions and uploaded attachments in prompts', async () => {
    const t = await host();
    const agent = await createAgent(t, { instructions: 'Always mention bananas.' });

    const upload = await t.api('POST', `/v1/agents/${agent.id}/files/upload?name=note.txt`, 'attachment body', {
      raw: 'attachment body',
      headers: { 'content-type': 'text/plain' },
    });
    expect(upload.status).toBe(201);
    expect(upload.json.file.path).toBe('note.txt');

    const badAttachments = await t.api('POST', `/v1/agents/${agent.id}/messages`, {
      clientMessageId: 'att-bad',
      text: 'hi',
      attachments: [{ path: 'missing.txt' }],
    });
    expect(badAttachments.status).toBe(400);
    expect(badAttachments.json.error.code).toBe('attachment_not_found');

    const traversal = await t.api('POST', `/v1/agents/${agent.id}/messages`, {
      clientMessageId: 'att-evil',
      text: 'hi',
      attachments: [{ path: '../host.json' }],
    });
    expect(traversal.status).toBe(400);

    const { user, assistant } = await sendAndWait(t, agent.id, 'see file', {
      attachments: [{ path: 'note.txt', name: 'note.txt', mime: 'text/plain' }],
    });
    expect(user.status).toBe('completed');
    const filePart = user.parts.find((p) => p.type === 'file') as any;
    expect(filePart).toMatchObject({
      type: 'file',
      path: 'note.txt',
      name: 'note.txt',
      mime: 'text/plain',
      size: 15,
    });
    const reply = (assistant.parts.find((p) => p.type === 'text') as any).text as string;
    expect(reply).toContain('Always mention bananas.');
    expect(reply).toContain('see file');
    expect(reply).toContain('note.txt');
    expect(reply).toContain('Attached files saved in your workspace');
  });
});

describe('sessions and config options', () => {
  test('reuses the provider session, applies config, and suppresses replayed history on load', async () => {
    const t = await host();
    const agent = await createAgent(t, {
      name: 'Sessioner',
      model: 'fake/model-b',
      effort: 'high',
      mode: 'plan',
    });

    const first = await sendAndWait(t, agent.id, 'first');
    expect(first.assistant.status).toBe('completed');
    const sessionRecord = t.host.store.getSession(agent.id);
    expect(sessionRecord).toBeTruthy();
    expect(sessionRecord!.provider).toBe('opencode');
    expect(sessionRecord!.providerSessionId).toMatch(/^fake_ses_/);
    const sessionId = sessionRecord!.providerSessionId;

    const statePath = join(agent.workspace, '.fake-acp-state.json');
    const stateAfterFirst = JSON.parse(readFileSync(statePath, 'utf8'));
    expect(stateAfterFirst[sessionId].turns).toBe(1);
    expect(stateAfterFirst[sessionId].config).toEqual({
      model: 'fake/model-b',
      effort: 'high',
      mode: 'plan',
    });

    const second = await sendAndWait(t, agent.id, 'second');
    expect(second.assistant.status).toBe('completed');
    expect(t.host.store.getSession(agent.id)!.providerSessionId).toBe(sessionId);
    expect(JSON.parse(readFileSync(statePath, 'utf8'))[sessionId].turns).toBe(2);

    // Simulate an idle session close: next turn must session/load the stored session.
    t.host.engine.shutdown();
    const third = await sendAndWait(t, agent.id, 'third');
    expect(third.assistant.status).toBe('completed');
    expect(t.host.store.getSession(agent.id)!.providerSessionId).toBe(sessionId);
    expect(JSON.parse(readFileSync(statePath, 'utf8'))[sessionId].turns).toBe(3);
    const thirdText = third.assistant.parts
      .filter((p) => p.type === 'text')
      .map((p) => (p as any).text)
      .join('');
    expect(thirdText).toBe('Echo: third');
    expect(thirdText).not.toContain('REPLAYED');
    expect(JSON.stringify(third.assistant)).not.toContain('REPLAYED');
    const textParts = third.assistant.parts.filter((p) => p.type === 'text');
    expect(textParts).toHaveLength(1);

    // Changing model applies to the live session.
    const patched = await t.api('PATCH', `/v1/agents/${agent.id}`, { model: 'fake/model-a', effort: 'low' });
    expect(patched.status).toBe(200);
    const fourth = await sendAndWait(t, agent.id, 'fourth');
    expect(fourth.assistant.status).toBe('completed');
    expect(t.host.store.getSession(agent.id)!.providerSessionId).toBe(sessionId);
    const stateAfterFourth = JSON.parse(readFileSync(statePath, 'utf8'))[sessionId];
    expect(stateAfterFourth.config.model).toBe('fake/model-a');
    expect(stateAfterFourth.config.effort).toBe('low');
    expect(stateAfterFourth.turns).toBe(4);

    // Switching approval mode rewrites config and restarts the session on next turn.
    await t.api('PATCH', `/v1/agents/${agent.id}`, { approvalMode: 'auto' });
    expect(readOpencodeJson(agent.workspace).permissions).toEqual([]);
    const fifth = await sendAndWait(t, agent.id, 'fifth');
    expect(fifth.assistant.status).toBe('completed');
    expect(t.host.store.getSession(agent.id)!.providerSessionId).toBe(sessionId);
  });

  test('creates a new provider session when the stored one cannot be loaded', async () => {
    const t = await host();
    const agent = await createAgent(t);
    const first = await sendAndWait(t, agent.id, 'hello');
    expect(first.assistant.status).toBe('completed');
    const oldSession = t.host.store.getSession(agent.id)!.providerSessionId;

    // Point the stored session at an unknown id so session/load fails and session/new is used.
    t.host.store.upsertSession(agent.id, 'opencode', 'fake_ses_missing', agent.workspace);
    t.host.engine.shutdown();
    const second = await sendAndWait(t, agent.id, 'again');
    expect(second.assistant.status).toBe('completed');
    const newSession = t.host.store.getSession(agent.id)!.providerSessionId;
    expect(newSession).not.toBe('fake_ses_missing');
    expect(newSession).not.toBe(oldSession);
    const text = (second.assistant.parts.find((p) => p.type === 'text') as any).text;
    expect(text).toBe('Echo: again');
  });
});

describe('approvals', () => {
  test('holds a tool call until approved, then resumes the turn', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t, { approvalMode: 'ask' });

    const { json } = await sendMessage(t, agent.id, 'please ask first');
    const userId = json.message.id;

    const requested = await ws.waitFor((e) => e.type === 'approval.requested', 'approval.requested');
    const approval = requested.data.approval;
    expect(approval.agentId).toBe(agent.id);
    expect(approval.status).toBe('pending');
    expect(approval.title).toBe('Run echo command');
    expect(approval.kind).toBe('execute');
    expect(approval.toolCallId).toMatch(/^call_/);
    expect(approval.messageId).toBeTruthy();
    expect(approval.detail.options.map((o: any) => o.kind)).toEqual(['allow_once', 'allow_always', 'reject_once']);
    expect(approval.detail.rawInput).toEqual({ command: 'echo hi' });
    expect(t.host.engine.getStatus(agent.id)).toBe('waiting_approval');
    const statusEvent = await ws.waitFor(
      (e) => e.type === 'agent.status' && e.data.status === 'waiting_approval',
      'waiting_approval status',
    );
    expect(statusEvent.data.activeMessageId).toBe(approval.messageId);

    const pending = await t.api('GET', `/v1/approvals?status=pending&agentId=${agent.id}`);
    expect(pending.status).toBe(200);
    expect(pending.json.approvals).toHaveLength(1);
    expect(pending.json.approvals[0].id).toBe(approval.id);

    const badDecision = await t.api('POST', `/v1/approvals/${approval.id}`, { decision: 'maybe' });
    expect(badDecision.status).toBe(400);
    const unknown = await t.api('POST', '/v1/approvals/apr_missing', { decision: 'deny' });
    expect(unknown.status).toBe(404);

    const resolved = await t.api('POST', `/v1/approvals/${approval.id}`, { decision: 'allow_once' });
    expect(resolved.status).toBe(200);
    expect(resolved.json.approval.status).toBe('resolved');
    expect(resolved.json.approval.decision).toBe('allow_once');
    expect(resolved.json.approval.resolvedAt).toBeTruthy();

    const again = await t.api('POST', `/v1/approvals/${approval.id}`, { decision: 'deny' });
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe('conflict');

    const resolvedEvent = await ws.waitFor(
      (e) => e.type === 'approval.resolved' && e.data.approval.id === approval.id,
      'approval.resolved',
    );
    expect(resolvedEvent.data.approval.decision).toBe('allow_once');

    const completed = await ws.waitFor(
      (e) => e.type === 'message.completed' && e.data.message.role === 'assistant',
      'assistant completion',
    );
    const assistant = completed.data.message;
    const toolCall = assistant.parts.find((p: any) => p.type === 'tool_call');
    expect(toolCall.status).toBe('completed');
    expect(toolCall.rawOutput).toBe('hi\n');
    const text = assistant.parts.find((p: any) => p.type === 'text');
    expect(text.text).toBe('Echo: please ask first');
    const user = await waitForMessage(t, agent.id, userId);
    expect(user.status).toBe('completed');
    expect(t.host.engine.getStatus(agent.id)).toBe('idle');

    const all = await t.api('GET', `/v1/approvals?status=all&agentId=${agent.id}`);
    expect(all.json.approvals).toHaveLength(1);
  });

  test('denying an approval marks the tool call failed and finishes the turn', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t, { approvalMode: 'ask' });
    await sendMessage(t, agent.id, 'ask and deny');

    const requested = await ws.waitFor((e) => e.type === 'approval.requested', 'approval.requested');
    const approvalId = requested.data.approval.id;
    const denied = await t.api('POST', `/v1/approvals/${approvalId}`, { decision: 'deny' });
    expect(denied.status).toBe(200);
    expect(denied.json.approval.decision).toBe('deny');

    const completed = await ws.waitFor(
      (e) => e.type === 'message.completed' && e.data.message.role === 'assistant',
      'assistant completion',
    );
    const assistant = completed.data.message;
    expect(assistant.status).toBe('completed');
    const toolCall = assistant.parts.find((p: any) => p.type === 'tool_call');
    expect(toolCall.status).toBe('failed');
    const text = assistant.parts.find((p: any) => p.type === 'text');
    expect(text.text).toContain('[tool rejected]');
    expect(t.host.engine.getStatus(agent.id)).toBe('idle');
  });

  test('auto mode allows tool requests without creating approvals', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t, { approvalMode: 'auto' });
    await sendMessage(t, agent.id, 'just ask directly');
    const completed = await ws.waitFor(
      (e) => e.type === 'message.completed' && e.data.message.role === 'assistant' && e.data.message.status === 'completed',
      'assistant completion',
    );
    const toolCall = completed.data.message.parts.find((p: any) => p.type === 'tool_call');
    expect(toolCall.status).toBe('completed');
    const approvals = await t.api('GET', `/v1/approvals?status=all&agentId=${agent.id}`);
    expect(approvals.json.approvals).toEqual([]);
    expect(ws.events.some((e) => e.type === 'approval.requested')).toBe(false);
  });

  test('stopping while waiting for approval cancels the approval and the turn', async () => {
    const t = await host();
    const ws = await t.ws();
    const agent = await createAgent(t, { approvalMode: 'ask' });
    await sendMessage(t, agent.id, 'ask me something');
    const requested = await ws.waitFor((e) => e.type === 'approval.requested', 'approval.requested');
    const approvalId = requested.data.approval.id;

    const stop = await t.api('POST', `/v1/agents/${agent.id}/stop`, { clearQueue: false });
    expect(stop.status).toBe(200);
    expect(stop.json.stopping).toBe(true);

    const cancelled = await ws.waitFor(
      (e) => e.type === 'message.completed' && e.data.message.role === 'assistant' && e.data.message.status === 'cancelled',
      'assistant cancelled',
    );
    expect(cancelled.data.message.error).toBeNull();
    const resolved = ws.events.find((e) => e.type === 'approval.resolved' && e.data.approval.id === approvalId);
    expect(resolved.data.approval.status).toBe('cancelled');
    const approval = await t.api('GET', '/v1/approvals?status=cancelled');
    expect(approval.json.approvals.map((a: any) => a.id)).toContain(approvalId);
    expect(t.host.engine.getStatus(agent.id)).toBe('idle');

    // The agent can still be used after cancellation.
    const next = await sendAndWait(t, agent.id, 'fresh start');
    expect(next.assistant.status).toBe('completed');
  });
});
