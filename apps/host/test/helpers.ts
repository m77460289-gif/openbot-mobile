import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Agent, Message } from '@openbot-mobile/contracts';
import { Logger } from '../src/logger';
import { createHost, type Host, type HostOptions } from '../src/server';

const BUN = process.execPath;
export const FAKE_AGENT = resolve(import.meta.dir, 'fake-acp-agent.ts');

export interface TestHost {
  host: Host;
  dir: string;
  dataDir: string;
  workspacesRoot: string;
  sockets: WebSocket[];
  cleanup(): Promise<void>;
  api(method: string, path: string, body?: unknown, extra?: ApiExtra): Promise<ApiResult>;
  ws(token?: string, options?: { viaHeader?: boolean }): Promise<WsClient>;
}

export interface ApiExtra {
  token?: string | null;
  headers?: Record<string, string>;
  raw?: string | Uint8Array | ArrayBuffer | Blob | FormData;
}

export interface ApiResult {
  status: number;
  json: any;
  text: string;
  headers: Headers;
}

export function makeFakeOpencode(dir: string): string {
  const wrapper = join(dir, 'fake-opencode');
  writeFileSync(
    wrapper,
    `#!/bin/sh\nexec ${JSON.stringify(BUN)} ${JSON.stringify(FAKE_AGENT)} "$@"\n`,
    { mode: 0o755 },
  );
  chmodSync(wrapper, 0o755);
  return wrapper;
}

export async function setupHost(
  options: Partial<HostOptions> & { providerCommand?: string } = {},
): Promise<TestHost> {
  const dir = mkdtempSync(join(tmpdir(), 'openbot-host-'));
  const dataDir = join(dir, 'data');
  const workspacesRoot = join(dir, 'agents');
  const providerCommand = options.providerCommand ?? makeFakeOpencode(dir);
  const host = createHost({
    paths: { dataDir, workspacesRoot, logFile: join(dir, 'host.log') },
    port: 0,
    logger: new Logger({ level: 'silent' }),
    ...options,
    providerCommand,
  });
  const sockets: WebSocket[] = [];

  const api = async (method: string, path: string, body?: unknown, extra: ApiExtra = {}): Promise<ApiResult> => {
    const token = extra.token === undefined ? host.config.token : extra.token;
    const headers: Record<string, string> = { ...(extra.headers ?? {}) };
    if (token) headers.authorization = `Bearer ${token}`;
    let payload: ApiExtra['raw'];
    if (extra.raw !== undefined) {
      payload = extra.raw;
    } else if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(`${host.url}${path}`, { method, headers, body: payload });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, json, text, headers: res.headers };
  };

  const ws = (token = host.config.token, wsOptions: { viaHeader?: boolean } = {}): Promise<WsClient> => {
    return new Promise((resolvePromise, reject) => {
      const url = wsOptions.viaHeader
        ? `ws://127.0.0.1:${host.port}/v1/ws`
        : `ws://127.0.0.1:${host.port}/v1/ws?token=${encodeURIComponent(token)}`;
      const socket = new WebSocket(
        url,
        wsOptions.viaHeader ? ({ headers: { authorization: `Bearer ${token}` } } as any) : undefined,
      );
      const client = new WsClient(socket);
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket connect timeout'));
        }
      }, 3000);
      socket.addEventListener('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        sockets.push(socket);
        resolvePromise(client);
      });
      socket.addEventListener('error', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('WebSocket connection failed'));
      });
    });
  };

  const cleanup = async (): Promise<void> => {
    for (const socket of sockets.splice(0)) {
      try {
        socket.close();
      } catch {
        /* ignore */
      }
    }
    try {
      await host.stop();
    } catch {
      /* ignore */
    }
    rmSync(dir, { recursive: true, force: true });
  };

  return { host, dir, dataDir, workspacesRoot, sockets, cleanup, api, ws };
}

export class WsClient {
  events: any[] = [];
  pongs = 0;
  closed = false;

  constructor(public readonly socket: WebSocket) {
    socket.addEventListener('message', (event: any) => {
      try {
        const data = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
        if (data && data.type === 'pong') this.pongs += 1;
        else if (data) this.events.push(data);
      } catch {
        /* ignore */
      }
    });
    socket.addEventListener('close', () => {
      this.closed = true;
    });
  }

  close(): void {
    try {
      this.socket.close();
    } catch {
      /* ignore */
    }
  }

  async waitFor(predicate: (event: any) => boolean, label = 'event', timeout = 8000): Promise<any> {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const match = this.events.find(predicate);
      if (match) return match;
      await Bun.sleep(15);
    }
    throw new Error(
      `Timed out waiting for ${label}. Seen events: ${this.events
        .map((e) => `${e.type}${e.seq ? `#${e.seq}` : ''}`)
        .join(', ')}`,
    );
  }
}

export async function until<T>(
  fn: () => T | Promise<T>,
  options: { timeout?: number; interval?: number; label?: string } = {},
): Promise<NonNullable<T>> {
  const timeout = options.timeout ?? 8000;
  const interval = options.interval ?? 20;
  const start = Date.now();
  let lastError: unknown = null;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value as NonNullable<T>;
    } catch (err) {
      lastError = err;
    }
    await Bun.sleep(interval);
  }
  throw new Error(
    `Timed out waiting for ${options.label ?? 'condition'}${lastError ? `: ${String(lastError)}` : ''}`,
  );
}

export async function createAgent(
  t: TestHost,
  body: Record<string, unknown> = {},
): Promise<Agent> {
  const res = await t.api('POST', '/v1/agents', { name: 'Coder', ...body });
  if (res.status !== 201) {
    throw new Error(`createAgent failed: ${res.status} ${res.text}`);
  }
  return res.json.agent as Agent;
}

export async function getMessages(
  t: TestHost,
  agentId: string,
  query = '',
): Promise<{ messages: Message[]; hasMore: boolean; nextCursor: string | null }> {
  const res = await t.api('GET', `/v1/agents/${agentId}/messages${query ? `?${query}` : ''}`);
  if (res.status !== 200) throw new Error(`getMessages failed: ${res.status} ${res.text}`);
  return res.json;
}

export async function sendMessage(
  t: TestHost,
  agentId: string,
  text: string,
  extra: Record<string, unknown> = {},
): Promise<{ status: number; json: any }> {
  const res = await t.api('POST', `/v1/agents/${agentId}/messages`, {
    clientMessageId: `c_${crypto.randomUUID()}`,
    text,
    ...extra,
  });
  return { status: res.status, json: res.json };
}

/** Waits until a message (by id) reaches a terminal status and returns its latest snapshot. */
export async function waitForMessage(
  t: TestHost,
  agentId: string,
  messageId: string,
  statuses: string[] = ['completed', 'failed', 'cancelled'],
  timeout = 8000,
): Promise<Message> {
  return until(
    async () => {
      const { messages } = await getMessages(t, agentId, 'limit=200');
      const msg = messages.find((m) => m.id === messageId);
      if (msg && statuses.includes(msg.status)) return msg;
      return null;
    },
    { timeout, label: `message ${messageId} to reach ${statuses.join('/')}` },
  );
}

/** Sends a message and waits for the assistant reply (the message right after the user one). */
export async function sendAndWait(
  t: TestHost,
  agentId: string,
  text: string,
  extra: Record<string, unknown> = {},
): Promise<{ user: Message; assistant: Message }> {
  const { json } = await sendMessage(t, agentId, text, extra);
  const userId = json.message.id as string;
  const user = await waitForMessage(t, agentId, userId);
  const { messages } = await getMessages(t, agentId, 'limit=200');
  const idx = messages.findIndex((m) => m.id === userId);
  const assistant = messages[idx + 1];
  if (!assistant || assistant.role !== 'assistant') {
    throw new Error('Assistant message not found after user message');
  }
  const finalAssistant = await waitForMessage(t, agentId, assistant.id);
  return { user, assistant: finalAssistant };
}
