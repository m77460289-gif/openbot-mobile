#!/usr/bin/env bun
/**
 * Fake ACP agent used by host tests. Implements the subset of the Agent Client
 * Protocol that the host relies on, with deterministic behaviour driven by
 * keywords in the prompt text: "ask", "fail", "slow", "crash".
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
if (argv.includes('--version')) {
  process.stdout.write('opencode v1.2.3\n');
  process.exit(0);
}
if (argv.includes('--help')) {
  process.stdout.write(
    'OpenCode command line interface\n\n  acp                Start an Agent Client Protocol server\n',
  );
  process.exit(0);
}

interface SessionState {
  cwd: string;
  config: Record<string, string>;
  turns: number;
  history: string[];
}

const sessions = new Map<string, SessionState>();
let sessionCounter = 0;
const stateFile = join(process.cwd(), '.fake-acp-state.json');

function loadState(): void {
  try {
    if (existsSync(stateFile)) {
      const raw = JSON.parse(readFileSync(stateFile, 'utf8')) as Record<string, SessionState>;
      for (const [id, st] of Object.entries(raw)) sessions.set(id, st);
    }
  } catch {
    /* ignore */
  }
}
function saveState(): void {
  try {
    writeFileSync(stateFile, JSON.stringify(Object.fromEntries(sessions)));
  } catch {
    /* ignore */
  }
}
loadState();

function send(message: unknown): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function configOptionsFor(st: SessionState): any[] {
  return [
    {
      id: 'model',
      name: 'Model',
      type: 'select',
      currentValue: st.config.model,
      options: [
        { value: 'fake/model-a', name: 'Fake Model A' },
        { value: 'fake/model-b', name: 'Fake Model B' },
      ],
    },
    {
      id: 'effort',
      name: 'Effort',
      type: 'select',
      currentValue: st.config.effort,
      options: ['default', 'low', 'high', 'max'].map((v) => ({ value: v, name: v })),
    },
    {
      id: 'mode',
      name: 'Mode',
      type: 'select',
      currentValue: st.config.mode,
      options: [
        { value: 'build', name: 'Build' },
        { value: 'plan', name: 'Plan' },
      ],
    },
  ];
}

function newSessionState(cwd: string): SessionState {
  return { cwd, config: { model: 'fake/model-a', effort: 'default', mode: 'build' }, turns: 0, history: [] };
}

function notifyUpdate(sessionId: string, update: Record<string, unknown>): void {
  send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update } });
}

/* --------------------------- incoming requests ---------------------------- */

let nextIncomingId = 1;
const incomingPending = new Map<string | number, (msg: any) => void>();

function requestClient(method: string, params: unknown): Promise<any> {
  const id = `fake_${nextIncomingId++}`;
  return new Promise((resolve) => {
    incomingPending.set(id, resolve);
    send({ jsonrpc: '2.0', id, method, params });
  });
}

interface ActivePrompt {
  cancelled: boolean;
  cancelWaiters: Array<() => void>;
}
const active = new Map<string, ActivePrompt>();

function waitCancelable(p: ActivePrompt, ms: number): Promise<void> {
  if (p.cancelled) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    p.cancelWaiters.push(finish);
  });
}

function onCancel(p: ActivePrompt): void {
  p.cancelled = true;
  for (const w of p.cancelWaiters.splice(0)) w();
}

function errorResponse(id: any, code: number, message: string): void {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handleRequest(method: string, params: any, id: any): Promise<void> {
  try {
    switch (method) {
      case 'initialize': {
        send({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: 1,
            agentInfo: { name: 'FakeOpenCode', version: '1.2.3' },
            agentCapabilities: {
              loadSession: true,
              promptCapabilities: { image: false, audio: false, embeddedContext: true },
              sessionCapabilities: { close: {}, delete: {}, fork: {}, list: {}, resume: {} },
            },
            authMethods: [],
          },
        });
        return;
      }
      case 'session/new': {
        const cwd = typeof params?.cwd === 'string' ? params.cwd : process.cwd();
        const sid = `fake_ses_${++sessionCounter}_${Date.now()}`;
        const st = newSessionState(cwd);
        sessions.set(sid, st);
        saveState();
        send({ jsonrpc: '2.0', id, result: { sessionId: sid, configOptions: configOptionsFor(st) } });
        return;
      }
      case 'session/load': {
        const sid = params?.sessionId;
        const st = sessions.get(sid);
        if (!st) {
          errorResponse(id, -32001, `Unknown session: ${sid}`);
          return;
        }
        // Simulate ACP history replay (notifications sent before responding).
        notifyUpdate(sid, {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: 'REPLAYED_HISTORY_SHOULD_BE_IGNORED' },
        });
        notifyUpdate(sid, {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: 'REPLAYED_HISTORY_SHOULD_BE_IGNORED' },
        });
        send({ jsonrpc: '2.0', id, result: { configOptions: configOptionsFor(st), modes: null } });
        return;
      }
      case 'session/set_config_option': {
        const sid = params?.sessionId;
        const st = sessions.get(sid);
        if (!st) {
          errorResponse(id, -32001, `Unknown session: ${sid}`);
          return;
        }
        const configId = params?.configId;
        const value = params?.value;
        const valid: Record<string, string[]> = {
          model: ['fake/model-a', 'fake/model-b'],
          effort: ['default', 'low', 'high', 'max'],
          mode: ['build', 'plan'],
        };
        if (!valid[configId] || !valid[configId]!.includes(value)) {
          errorResponse(id, -32602, `Invalid config option ${configId}=${value}`);
          return;
        }
        st.config[configId] = value;
        saveState();
        send({ jsonrpc: '2.0', id, result: { configOptions: configOptionsFor(st) } });
        return;
      }
      case 'session/prompt': {
        const sid = params?.sessionId;
        const st = sessions.get(sid);
        if (!st) {
          errorResponse(id, -32001, `Unknown session: ${sid}`);
          return;
        }
        const text = Array.isArray(params?.prompt)
          ? params.prompt.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('\n')
          : '';
        void runPrompt(sid, st, text, id);
        return;
      }
      default:
        errorResponse(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    errorResponse(id, -32603, err instanceof Error ? err.message : String(err));
  }
}

async function runPrompt(sessionId: string, st: SessionState, text: string, id: any): Promise<void> {
  const p: ActivePrompt = { cancelled: false, cancelWaiters: [] };
  active.set(sessionId, p);
  try {
    if (/\bcrash\b/.test(text)) {
      process.exit(1);
    }
    if (/\bfail\b/.test(text)) {
      errorResponse(id, -32000, 'fake agent failure');
      return;
    }
    st.turns += 1;
    st.history.push(text);
    saveState();

    notifyUpdate(sessionId, {
      sessionUpdate: 'agent_thought_chunk',
      content: { type: 'text', text: 'Thinking… ' },
    });

    const reply = `Echo: ${text.replace(/\s+/g, ' ').trim()}`;
    const chunks = reply.match(/.{1,12}/g) ?? [reply];
    const slow = /\bslow\b/.test(text);
    for (const chunk of chunks) {
      if (p.cancelled) break;
      notifyUpdate(sessionId, {
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: chunk },
      });
      if (slow) await waitCancelable(p, 40);
      else await Bun.sleep(1);
    }
    if (p.cancelled) {
      send({ jsonrpc: '2.0', id, result: { stopReason: 'cancelled' } });
      return;
    }

    // Always exercise a tool call; "ask" triggers a permission request.
    const toolCallId = `call_${sessionId.slice(-4)}_${st.turns}`;
    notifyUpdate(sessionId, {
      sessionUpdate: 'tool_call',
      toolCallId,
      name: 'bash',
      title: 'Run echo command',
      kind: 'execute',
      status: 'pending',
      rawInput: { command: 'echo hi' },
      locations: [{ path: join(st.cwd, 'hello.txt') }],
    });
    let allowed = true;
    if (/\bask\b/.test(text)) {
      notifyUpdate(sessionId, {
        sessionUpdate: 'tool_call_update',
        toolCallId,
        status: 'in_progress',
      });
      const responsePromise = requestClient('session/request_permission', {
        sessionId,
        toolCall: {
          toolCallId,
          name: 'bash',
          title: 'Run echo command',
          kind: 'execute',
          status: 'pending',
          rawInput: { command: 'echo hi' },
          locations: [{ path: join(st.cwd, 'hello.txt') }],
        },
        options: [
          { optionId: 'opt_allow_once', name: 'Allow once', kind: 'allow_once' },
          { optionId: 'opt_allow_always', name: 'Always allow', kind: 'allow_always' },
          { optionId: 'opt_reject_once', name: 'Reject', kind: 'reject_once' },
        ],
      });
      const onCancel = () => {
        // Unblock the prompt when cancelled while waiting for approval.
        incomingPending.delete('fake_cancel');
      };
      p.cancelWaiters.push(onCancel);
      const response = await responsePromise;
      if (p.cancelled) {
        send({ jsonrpc: '2.0', id, result: { stopReason: 'cancelled' } });
        return;
      }
      const outcome = response?.result?.outcome;
      const optionId = outcome?.outcome === 'selected' ? outcome.optionId : null;
      if (optionId === 'opt_reject_once') {
        allowed = false;
      } else if (optionId !== 'opt_allow_once' && optionId !== 'opt_allow_always') {
        send({ jsonrpc: '2.0', id, result: { stopReason: 'cancelled' } });
        return;
      }
    }
    notifyUpdate(sessionId, {
      sessionUpdate: 'tool_call_update',
      toolCallId,
      status: allowed ? 'completed' : 'failed',
      content: [{ type: 'content', content: { type: 'text', text: allowed ? 'hi' : 'rejected by user' } }],
      rawOutput: allowed ? 'hi\n' : 'Error: rejected',
    });
    if (!allowed) {
      notifyUpdate(sessionId, {
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: ' [tool rejected]' },
      });
    }
    notifyUpdate(sessionId, {
      sessionUpdate: 'usage_update',
      used: 120,
      size: 100000,
      cost: { amount: 0.002, currency: 'USD' },
    });
    send({
      jsonrpc: '2.0',
      id,
      result: {
        stopReason: 'end_turn',
        usage: { inputTokens: 11, outputTokens: 22, totalTokens: 33 },
      },
    });
  } catch (err) {
    errorResponse(id, -32603, err instanceof Error ? err.message : String(err));
  } finally {
    if (active.get(sessionId) === p) active.delete(sessionId);
  }
}

function handleLine(line: string): void {
  if (!line.trim()) return;
  let msg: any;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  if (typeof msg.method === 'string' && msg.id !== undefined && msg.id !== null) {
    void handleRequest(msg.method, msg.params ?? {}, msg.id);
    return;
  }
  if (typeof msg.method === 'string') {
    if (msg.method === 'session/cancel') {
      const sid = msg.params?.sessionId;
      const p = active.get(sid);
      if (p) onCancel(p);
    }
    return;
  }
  if (msg.id !== undefined && msg.id !== null) {
    const resolver = incomingPending.get(msg.id);
    if (resolver) {
      incomingPending.delete(msg.id);
      resolver(msg);
    }
  }
}

/* --------------------------------- main ---------------------------------- */

let buffer = '';
const decoder = new TextDecoder();
const reader = Bun.stdin.stream().getReader();
void (async () => {
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        handleLine(line);
      }
    }
  } catch {
    /* stdin closed */
  }
  process.exit(0);
})();
