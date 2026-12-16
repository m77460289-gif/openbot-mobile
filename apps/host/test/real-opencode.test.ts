import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '../src/logger';
import { createHost, type Host } from '../src/server';

/**
 * Optional end-to-end test against the real `opencode acp` binary.
 * Run with: OPENBOT_REAL_TEST=1 bun test apps/host/test/real-opencode.test.ts
 */
const enabled = process.env.OPENBOT_REAL_TEST === '1';
const maybe = enabled ? describe : describe.skip;

maybe('real opencode ACP integration', () => {
  let host: Host | null = null;
  let dir = '';
  const token = () => host!.config.token;

  async function api(method: string, path: string, body?: unknown) {
    const res = await fetch(`${host!.url}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token()}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  }

  async function waitFor<T>(fn: () => Promise<T | null>, timeoutMs: number, label: string): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const v = await fn();
      if (v) return v;
      await Bun.sleep(250);
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  test('detects opencode, probes models and completes a text turn', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-real-'));
    host = createHost({
      paths: { dataDir: join(dir, 'data'), workspacesRoot: join(dir, 'agents'), logFile: join(dir, 'host.log') },
      port: 0,
      logger: new Logger({ level: process.env.OPENBOT_REAL_LOG === '1' ? 'debug' : 'warn' }),
      idleTimeoutMs: 60_000,
    });

    const info = await api('GET', '/v1/info');
    expect(info.status).toBe(200);
    expect(info.json.provider.available).toBe(true);
    console.log('opencode version:', info.json.provider.version);

    const models = await api('GET', '/v1/providers/opencode/models');
    expect(models.status).toBe(200);
    expect(models.json.available).toBe(true);
    expect(models.json.models.length).toBeGreaterThan(0);
    const modelValues = models.json.models.map((m: any) => m.value);
    console.log('models:', modelValues.slice(0, 6).join(', '), '| default:', models.json.defaultModel);
    console.log('efforts:', models.json.efforts.join(','), '| modes:', models.json.modes.join(','));

    const create = await api('POST', '/v1/agents', {
      name: 'Real Tester',
      instructions: 'You are a terse test assistant.',
      approvalMode: 'ask',
      workspaceName: 'real-test',
      model: models.json.defaultModel,
    });
    expect(create.status).toBe(201);
    const agent = create.json.agent;
    expect(existsSync(join(agent.workspace, 'opencode.json'))).toBe(true);
    const cfg = JSON.parse(readFileSync(join(agent.workspace, 'opencode.json'), 'utf8'));
    expect(cfg.permissions.length).toBeGreaterThan(0);

    const send = await api('POST', `/v1/agents/${agent.id}/messages`, {
      clientMessageId: `real-${Date.now()}`,
      text: 'Reply with exactly one word: PONG. Do not use any tools.',
    });
    expect(send.status).toBe(202);
    const userId = send.json.message.id;

    const done = await waitFor(
      async () => {
        const page = await api('GET', `/v1/agents/${agent.id}/messages?limit=10`);
        const user = page.json.messages.find((m: any) => m.id === userId);
        const assistant = page.json.messages.find((m: any) => m.role === 'assistant');
        if (user && assistant && ['completed', 'failed', 'cancelled'].includes(assistant.status)) {
          return { user, assistant };
        }
        return null;
      },
      120_000,
      'real opencode reply',
    );
    console.log('assistant status:', done.assistant.status, 'error:', done.assistant.error);
    const text = done.assistant.parts
      .filter((p: any) => p.type === 'text')
      .map((p: any) => p.text)
      .join('');
    console.log('assistant text:', JSON.stringify(text.slice(0, 300)));
    console.log('usage:', JSON.stringify(done.assistant.usage));
    expect(done.assistant.status).toBe('completed');
    expect(text.toUpperCase()).toContain('PONG');
    expect(done.user.status).toBe('completed');
    expect(host!.store.getSession(agent.id)?.providerSessionId).toBeTruthy();
  }, 180_000);

  test('second turn reuses the session and streams', async () => {
    if (!host) return;
    const agents = await api('GET', '/v1/agents');
    const agent = agents.json.agents[0];
    if (!agent) return;
    const send = await api('POST', `/v1/agents/${agent.id}/messages`, {
      clientMessageId: `real-2-${Date.now()}`,
      text: 'Now reply with exactly: SECOND',
    });
    expect(send.status).toBe(202);
    const userId = send.json.message.id;
    const done = await waitFor(
      async () => {
        const page = await api('GET', `/v1/agents/${agent.id}/messages?limit=20`);
        const user = page.json.messages.find((m: any) => m.id === userId);
        const assistants = page.json.messages.filter((m: any) => m.role === 'assistant');
        const assistant = assistants[assistants.length - 1];
        if (user && assistant && user.status === 'completed' && assistant.status === 'completed') {
          return { user, assistant };
        }
        return null;
      },
      120_000,
      'second real reply',
    );
    const text = done.assistant.parts
      .filter((p: any) => p.type === 'text')
      .map((p: any) => p.text)
      .join('');
    console.log('second reply:', JSON.stringify(text.slice(0, 200)));
    expect(text.toUpperCase()).toContain('SECOND');
  }, 180_000);

  afterAll(async () => {
    if (host) {
      try {
        await host.stop();
      } catch {
        /* ignore */
      }
    }
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
});
