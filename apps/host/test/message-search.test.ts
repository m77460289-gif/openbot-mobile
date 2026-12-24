import { afterEach, describe, expect, test } from 'bun:test';
import {
  MESSAGE_SEARCH_QUERY_MAX,
  MESSAGE_SEARCH_SNIPPET_LENGTH,
  buildSearchSnippet,
  type Message,
  type MessageRole,
  type MessageStatus,
} from '@openbot-mobile/contracts';
import { escapeLikePattern } from '../src/search';
import {
  createAgent,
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

function storedMessage(
  t: TestHost,
  agentId: string,
  role: MessageRole,
  status: MessageStatus,
  text?: string,
): Message {
  const message = t.host.store.createMessage({ agentId, role, status });
  if (text !== undefined) {
    t.host.store.createPart({ messageId: message.id, type: 'text', payload: { text } });
  }
  return t.host.store.getMessage(message.id)!;
}

function addPart(
  t: TestHost,
  message: Message,
  type: 'text' | 'thinking' | 'file',
  payload: Record<string, unknown>,
): void {
  t.host.store.createPart({ messageId: message.id, type, payload });
}

async function search(
  t: TestHost,
  agentId: string,
  params: string,
): Promise<{ status: number; json: any }> {
  const res = await t.api('GET', `/v1/agents/${agentId}/messages/search?${params}`);
  return { status: res.status, json: res.json };
}

function q(value: string): string {
  return `q=${encodeURIComponent(value)}`;
}

describe('message search', () => {
  test('matches normalized Persian/English text, ignores case and returns newest-first results', async () => {
    const t = await host();
    const agent = await createAgent(t);

    const persian = storedMessage(t, agent.id, 'user', 'completed', 'سلام يار عزيز');
    const english = storedMessage(t, agent.id, 'assistant', 'completed', 'Hello World from OpenCode');
    const failedArabicKaf = storedMessage(t, agent.id, 'user', 'failed', 'HELLO again — كد قديم');
    const multiPart = storedMessage(t, agent.id, 'assistant', 'completed');
    addPart(t, multiPart, 'text', { text: 'first line' });
    addPart(t, multiPart, 'text', { text: 'second Hello line' });

    const persianRes = await search(t, agent.id, q('  سلام   یار  '));
    expect(persianRes.status).toBe(200);
    expect(persianRes.json.agentId).toBe(agent.id);
    expect(persianRes.json.query).toBe('سلام یار');
    expect(persianRes.json.results).toHaveLength(1);
    expect(persianRes.json.results[0]).toEqual({
      messageId: persian.id,
      author: 'user',
      snippet: 'سلام يار عزيز',
      createdAt: persian.createdAt,
    });

    const hello = await search(t, agent.id, q('Hello'));
    expect(hello.status).toBe(200);
    expect(hello.json.query).toBe('hello');
    expect(hello.json.results.map((r: any) => r.messageId)).toEqual([
      multiPart.id,
      failedArabicKaf.id,
      english.id,
    ]);
    expect(hello.json.results.map((r: any) => r.author)).toEqual(['assistant', 'user', 'assistant']);
    expect(hello.json.results[0].snippet).toBe('first line\nsecond Hello line');
    expect(hello.json.hasMore).toBe(false);
    expect(hello.json.nextCursor).toBeNull();

    const kaf = await search(t, agent.id, q('کد'));
    expect(kaf.status).toBe(200);
    expect(kaf.json.results.map((r: any) => r.messageId)).toEqual([failedArabicKaf.id]);

    const whitespace = await search(t, agent.id, q('  second   hello '));
    expect(whitespace.status).toBe(200);
    expect(whitespace.json.results.map((r: any) => r.messageId)).toEqual([multiPart.id]);

    const none = await search(t, agent.id, q('missing phrase'));
    expect(none.status).toBe(200);
    expect(none.json.results).toEqual([]);
    expect(none.json.hasMore).toBe(false);
  });

  test('scopes search to terminal user/assistant text parts of one agent', async () => {
    const t = await host();
    const agent = await createAgent(t);
    const other = await createAgent(t, { name: 'Other' });

    storedMessage(t, agent.id, 'system', 'completed', 'needle system');
    for (const status of ['queued', 'sent', 'streaming'] as const) {
      storedMessage(t, agent.id, 'user', status, `needle user ${status}`);
      storedMessage(t, agent.id, 'assistant', status, `needle assistant ${status}`);
    }

    const thinkingOnly = storedMessage(t, agent.id, 'assistant', 'completed', 'plain answer');
    addPart(t, thinkingOnly, 'thinking', { text: 'needle only in thinking' });
    const fileOnly = storedMessage(t, agent.id, 'assistant', 'completed');
    addPart(t, fileOnly, 'file', {
      path: 'uploads/needle.txt',
      name: 'needle.txt',
      mime: 'text/plain',
      size: 10,
    });
    const thinkingAndText = storedMessage(t, agent.id, 'assistant', 'completed', 'safe text');
    addPart(t, thinkingAndText, 'thinking', { text: 'needle hidden reasoning' });

    const cancelled = storedMessage(t, agent.id, 'user', 'cancelled', 'needle cancelled');
    const failed = storedMessage(t, agent.id, 'assistant', 'failed', 'needle failed');
    const foreign = storedMessage(t, other.id, 'user', 'completed', 'needle foreign');

    const res = await search(t, agent.id, q('needle'));
    expect(res.status).toBe(200);
    expect(res.json.results.map((r: any) => r.messageId)).toEqual([failed.id, cancelled.id]);
    expect(res.json.results.map((r: any) => r.author)).toEqual(['assistant', 'user']);

    const otherRes = await search(t, other.id, q('needle'));
    expect(otherRes.status).toBe(200);
    expect(otherRes.json.results.map((r: any) => r.messageId)).toEqual([foreign.id]);
  });

  test('treats LIKE wildcards and backslashes literally', async () => {
    const t = await host();
    const agent = await createAgent(t);

    const percent = storedMessage(t, agent.id, 'user', 'completed', 'progress 100% done');
    storedMessage(t, agent.id, 'assistant', 'completed', 'progress 100 percent');
    const underscore = storedMessage(t, agent.id, 'user', 'completed', 'snake_case token');
    storedMessage(t, agent.id, 'assistant', 'completed', 'snakeXcase token');
    const backslash = storedMessage(t, agent.id, 'assistant', 'completed', 'path C:\\temp\\file');

    expect((await search(t, agent.id, q('100%'))).json.results.map((r: any) => r.messageId)).toEqual([percent.id]);
    expect((await search(t, agent.id, q('%'))).json.results.map((r: any) => r.messageId)).toEqual([percent.id]);
    expect((await search(t, agent.id, q('_'))).json.results.map((r: any) => r.messageId)).toEqual([underscore.id]);
    expect((await search(t, agent.id, q('snake_case'))).json.results.map((r: any) => r.messageId)).toEqual([
      underscore.id,
    ]);
    expect((await search(t, agent.id, q('snake%case'))).json.results).toEqual([]);
    expect((await search(t, agent.id, q('C:\\temp'))).json.results.map((r: any) => r.messageId)).toEqual([
      backslash.id,
    ]);

    expect(escapeLikePattern('a%b_c\\d')).toBe('a\\%b\\_c\\\\d');
  });

  test('collapses whitespace and paginates newest-first with a rowid cursor', async () => {
    const t = await host();
    const agent = await createAgent(t);

    const ids: string[] = [];
    for (let i = 1; i <= 5; i += 1) {
      ids.push(storedMessage(t, agent.id, i % 2 ? 'user' : 'assistant', 'completed', `alpha item ${i}`).id);
    }
    const multiline = storedMessage(t, agent.id, 'assistant', 'completed', 'alpha\n\n   beta\tvalue');
    const allIds = [...ids, multiline.id];

    const spaced = await search(t, agent.id, q('  alpha   beta  '));
    expect(spaced.status).toBe(200);
    expect(spaced.json.results.map((r: any) => r.messageId)).toEqual([multiline.id]);

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const params = `q=alpha&limit=2${cursor ? `&before=${encodeURIComponent(cursor)}` : ''}`;
      const page = await search(t, agent.id, params);
      expect(page.status).toBe(200);
      expect(page.json.results.length).toBeLessThanOrEqual(2);
      seen.push(...page.json.results.map((r: any) => r.messageId));
      cursor = page.json.nextCursor;
      pages += 1;
      expect(pages).toBeLessThan(10);
    } while (cursor);

    expect(pages).toBe(3);
    expect(seen).toEqual([...allIds].reverse());
    expect(new Set(seen).size).toBe(allIds.length);

    const first = await search(t, agent.id, 'q=alpha&limit=0');
    expect(first.status).toBe(200);
    expect(first.json.results).toHaveLength(1);
    expect(first.json.hasMore).toBe(true);

    const lastPage = await search(t, agent.id, 'q=alpha&limit=50');
    expect(lastPage.status).toBe(200);
    expect(lastPage.json.results).toHaveLength(6);
    expect(lastPage.json.hasMore).toBe(false);
    expect(lastPage.json.nextCursor).toBeNull();
  });

  test('validates query, cursor, limit and agent existence', async () => {
    const t = await host();
    const agent = await createAgent(t);
    storedMessage(t, agent.id, 'user', 'completed', 'hello');

    for (const params of ['', 'q=', 'q=%20%20%20']) {
      const res = await search(t, agent.id, params);
      expect(res.status).toBe(400);
      expect(res.json.error.code).toBe('invalid_body');
    }
    const tooLong = await search(t, agent.id, q('x'.repeat(MESSAGE_SEARCH_QUERY_MAX + 1)));
    expect(tooLong.status).toBe(400);
    const maxLength = await search(t, agent.id, q('x'.repeat(MESSAGE_SEARCH_QUERY_MAX)));
    expect(maxLength.status).toBe(200);

    const badCursor = await search(t, agent.id, 'q=hello&before=abc');
    expect(badCursor.status).toBe(400);
    const zeroCursor = await search(t, agent.id, 'q=hello&before=0');
    expect(zeroCursor.status).toBe(400);

    const missing = await search(t, 'ag_missing', 'q=hello');
    expect(missing.status).toBe(404);
    expect(missing.json.error.code).toBe('not_found');

    const unauthorized = await t.api('GET', `/v1/agents/${agent.id}/messages/search?q=hello`, undefined, {
      token: null,
    });
    expect(unauthorized.status).toBe(401);

    const badLimit = await search(t, agent.id, 'q=hello&limit=-5');
    expect(badLimit.status).toBe(200);
    expect(badLimit.json.results).toHaveLength(1);
  });

  test('builds bounded snippets around matches without splitting surrogate pairs', async () => {
    const t = await host();
    const agent = await createAgent(t);

    const longTail = `${'a'.repeat(900)} NEEDLE at the end`;
    const longHead = `NEEDLE at the start ${'b'.repeat(900)}`;
    const tail = storedMessage(t, agent.id, 'user', 'completed', longTail);
    const head = storedMessage(t, agent.id, 'assistant', 'completed', longHead);

    const tailRes = await search(t, agent.id, q('needle'));
    expect(tailRes.status).toBe(200);
    expect(tailRes.json.results[0]).toMatchObject({ messageId: head.id });
    expect(tailRes.json.results[0].snippet.endsWith('…')).toBe(true);
    expect(tailRes.json.results[0].snippet.startsWith('NEEDLE at the start')).toBe(true);
    expect(tailRes.json.results[0].snippet.length).toBeLessThanOrEqual(MESSAGE_SEARCH_SNIPPET_LENGTH + 2);

    expect(tailRes.json.results[1]).toMatchObject({ messageId: tail.id });
    expect(tailRes.json.results[1].snippet.startsWith('…')).toBe(true);
    expect(tailRes.json.results[1].snippet).toContain('NEEDLE at the end');
    expect(tailRes.json.results[1].snippet.length).toBeLessThanOrEqual(MESSAGE_SEARCH_SNIPPET_LENGTH + 2);

    const emojiText = `${'😀'.repeat(400)} target ${'😀'.repeat(400)}`;
    const snippet = buildSearchSnippet(emojiText, 'target');
    expect(snippet).toContain('target');
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
    expect(snippet.isWellFormed()).toBe(true);
    expect(snippet).not.toContain('\uFFFD');

    expect(buildSearchSnippet('short text', 'short')).toBe('short text');
    expect(buildSearchSnippet(`line1\r\nline2 ${'x'.repeat(400)}`, 'line2')).toContain('line1\nline2');
  });

  test('finds sent user and assistant messages end to end', async () => {
    const t = await host();
    const agent = await createAgent(t);
    const { user, assistant } = await sendAndWait(t, agent.id, 'SearchToken سلام دنيا');

    const res = await search(t, agent.id, q('searchtoken'));
    expect(res.status).toBe(200);
    expect(res.json.results.map((r: any) => r.messageId)).toEqual([assistant.id, user.id]);
    expect(res.json.results[0].author).toBe('assistant');
    expect(res.json.results[1].author).toBe('user');

    const persian = await search(t, agent.id, q('دنیا'));
    expect(persian.json.results.map((r: any) => r.messageId)).toEqual([assistant.id, user.id]);
  });
});
