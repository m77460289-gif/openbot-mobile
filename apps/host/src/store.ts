import type { Database } from 'bun:sqlite';
import { NORMALIZED_TEXT_SQL, buildSearchLikePattern } from './search';
import {
  MESSAGE_PIN_TEXT_LIMIT,
  MESSAGE_PINS_LIMIT,
  MESSAGE_PINS_LIST_LIMIT,
  MESSAGE_SEARCH_DEFAULT_LIMIT,
  MESSAGE_SEARCH_LIMIT_MAX,
  buildSearchSnippet,
  isMessagePinnable,
  normalizeSearchQuery,
  type Agent,
  type AgentStatus,
  type Approval,
  type ApprovalDecision,
  type ApprovalDetail,
  type ApprovalMode,
  type ApprovalOption,
  type ApprovalStatus,
  type FilePart,
  type FileRef,
  type Message,
  type MessagePart,
  type MessageRole,
  type MessageSearchResult,
  type MessageStatus,
  type MessageUsage,
  type PartBase,
  type PinnedMessage,
  type QueueItem,
  type QueueState,
  type ToolCallData,
  type ToolLocation,
} from '@openbot-mobile/contracts';

type Row = Record<string, any>;

/* -------------------------------------------------------------------------- */
/*  Row types                                                                  */
/* -------------------------------------------------------------------------- */

interface AgentRow {
  id: string;
  name: string;
  emoji: string;
  color: string;
  description: string;
  instructions: string;
  provider: string;
  model: string | null;
  effort: string | null;
  mode: string | null;
  approval_mode: ApprovalMode;
  workspace: string;
  pinned: number;
  archived: number;
  created_at: string;
  updated_at: string;
}

interface SessionRow {
  id: string;
  agent_id: string;
  provider: string;
  provider_session_id: string;
  cwd: string;
  created_at: string;
  last_used_at: string;
}

export interface AgentSessionRecord {
  id: string;
  agentId: string;
  provider: string;
  providerSessionId: string;
  cwd: string;
  createdAt: string;
  lastUsedAt: string;
}

interface MessageRow {
  row_id?: number;
  id: string;
  agent_id: string;
  session_id: string | null;
  role: MessageRole;
  status: MessageStatus;
  client_message_id: string | null;
  error: string | null;
  usage_json: string | null;
  created_at: string;
  completed_at: string | null;
  pinned_at: string | null;
}

interface PartRow {
  id: string;
  message_id: string;
  idx: number;
  type: MessagePart['type'];
  payload_json: string;
  created_at: string;
  updated_at: string;
}

interface ApprovalRow {
  id: string;
  agent_id: string;
  message_id: string | null;
  tool_call_id: string;
  title: string;
  kind: string;
  detail_json: string;
  status: ApprovalStatus;
  decision: ApprovalDecision | null;
  created_at: string;
  resolved_at: string | null;
}

interface QueueRow {
  id: string;
  agent_id: string;
  message_id: string;
  text: string;
  attachments_json: string;
  state: QueueState;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/* -------------------------------------------------------------------------- */
/*  Store                                                                      */
/* -------------------------------------------------------------------------- */

export class Store {
  constructor(private readonly db: Database) {}

  close(): void {
    try {
      this.db.close();
    } catch {
      /* ignore */
    }
  }

  private getOne<T>(sql: string, ...params: any[]): T | null {
    return (this.db.query(sql).get(...params) as T | null) ?? null;
  }

  private getAll<T>(sql: string, ...params: any[]): T[] {
    return this.db.query(sql).all(...params) as T[];
  }

  private run(sql: string, ...params: any[]): { changes: number; lastInsertRowid: number | bigint } {
    return this.db.query(sql).run(...params) as { changes: number; lastInsertRowid: number | bigint };
  }

  /* ----------------------------- settings -------------------------------- */

  getSetting(key: string): string | null {
    const row = this.getOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
    return row?.value ?? null;
  }

  setSetting(key: string, value: string): void {
    this.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      value,
    );
  }

  /* ------------------------------ agents --------------------------------- */

  private mapAgent(row: AgentRow): Agent {
    const workspace = row.workspace;
    const parts = workspace.split('/').filter(Boolean);
    return {
      id: row.id,
      name: row.name,
      emoji: row.emoji,
      color: row.color,
      description: row.description,
      instructions: row.instructions,
      provider: row.provider,
      model: row.model,
      effort: row.effort,
      mode: row.mode,
      approvalMode: row.approval_mode,
      workspace,
      workspaceName: parts[parts.length - 1] ?? row.id,
      pinned: !!row.pinned,
      archived: !!row.archived,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  listAgents(includeArchived = false): Agent[] {
    const rows = includeArchived
      ? this.getAll<AgentRow>('SELECT * FROM agents ORDER BY pinned DESC, created_at ASC')
      : this.getAll<AgentRow>('SELECT * FROM agents WHERE archived = 0 ORDER BY pinned DESC, created_at ASC');
    return rows.map((r) => this.mapAgent(r));
  }

  getAgent(id: string): Agent | null {
    const row = this.getOne<AgentRow>('SELECT * FROM agents WHERE id = ?', id);
    return row ? this.mapAgent(row) : null;
  }

  findAgentByWorkspace(workspace: string): Agent | null {
    const row = this.getOne<AgentRow>('SELECT * FROM agents WHERE workspace = ?', workspace);
    return row ? this.mapAgent(row) : null;
  }

  createAgent(input: {
    id: string;
    name: string;
    emoji: string;
    color: string;
    description: string;
    instructions: string;
    provider: string;
    model: string | null;
    effort: string | null;
    mode: string | null;
    approvalMode: ApprovalMode;
    workspace: string;
    pinned: boolean;
  }): Agent {
    const ts = nowIso();
    this.run(
      `INSERT INTO agents (id, name, emoji, color, description, instructions, provider, model, effort, mode, approval_mode, workspace, pinned, archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      input.id,
      input.name,
      input.emoji,
      input.color,
      input.description,
      input.instructions,
      input.provider,
      input.model,
      input.effort,
      input.mode,
      input.approvalMode,
      input.workspace,
      input.pinned ? 1 : 0,
      ts,
      ts,
    );
    return this.getAgent(input.id)!;
  }

  updateAgent(
    id: string,
    patch: Partial<{
      name: string;
      emoji: string;
      color: string;
      description: string;
      instructions: string;
      provider: string;
      model: string | null;
      effort: string | null;
      mode: string | null;
      approvalMode: ApprovalMode;
      pinned: boolean;
      archived: boolean;
    }>,
  ): Agent | null {
    const existing = this.getAgent(id);
    if (!existing) return null;
    const sets: string[] = [];
    const params: any[] = [];
    const add = (col: string, value: any) => {
      sets.push(`${col} = ?`);
      params.push(value);
    };
    if (patch.name !== undefined) add('name', patch.name);
    if (patch.emoji !== undefined) add('emoji', patch.emoji);
    if (patch.color !== undefined) add('color', patch.color);
    if (patch.description !== undefined) add('description', patch.description);
    if (patch.instructions !== undefined) add('instructions', patch.instructions);
    if (patch.provider !== undefined) add('provider', patch.provider);
    if (patch.model !== undefined) add('model', patch.model);
    if (patch.effort !== undefined) add('effort', patch.effort);
    if (patch.mode !== undefined) add('mode', patch.mode);
    if (patch.approvalMode !== undefined) add('approval_mode', patch.approvalMode);
    if (patch.pinned !== undefined) add('pinned', patch.pinned ? 1 : 0);
    if (patch.archived !== undefined) add('archived', patch.archived ? 1 : 0);
    add('updated_at', nowIso());
    params.push(id);
    this.run(`UPDATE agents SET ${sets.join(', ')} WHERE id = ?`, ...params);
    return this.getAgent(id);
  }

  deleteAgent(id: string): boolean {
    const res = this.run('DELETE FROM agents WHERE id = ?', id);
    return res.changes > 0;
  }

  /* ------------------------------ sessions ------------------------------- */

  getSession(agentId: string): AgentSessionRecord | null {
    const row = this.getOne<SessionRow>('SELECT * FROM sessions WHERE agent_id = ?', agentId);
    if (!row) return null;
    return {
      id: row.id,
      agentId: row.agent_id,
      provider: row.provider,
      providerSessionId: row.provider_session_id,
      cwd: row.cwd,
      createdAt: row.created_at,
      lastUsedAt: row.last_used_at,
    };
  }

  upsertSession(agentId: string, provider: string, providerSessionId: string, cwd: string): AgentSessionRecord {
    const ts = nowIso();
    const existing = this.getSession(agentId);
    if (existing) {
      this.run(
        'UPDATE sessions SET provider = ?, provider_session_id = ?, cwd = ?, last_used_at = ? WHERE agent_id = ?',
        provider,
        providerSessionId,
        cwd,
        ts,
        agentId,
      );
    } else {
      this.run(
        'INSERT INTO sessions (id, agent_id, provider, provider_session_id, cwd, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        randomId('ses'),
        agentId,
        provider,
        providerSessionId,
        cwd,
        ts,
        ts,
      );
    }
    return this.getSession(agentId)!;
  }

  touchSession(agentId: string): void {
    this.run('UPDATE sessions SET last_used_at = ? WHERE agent_id = ?', nowIso(), agentId);
  }

  /* ------------------------------ messages ------------------------------- */

  private mapPart(row: PartRow): MessagePart {
    const payload = parseJson<Record<string, any>>(row.payload_json, {});
    return {
      ...payload,
      id: row.id,
      messageId: row.message_id,
      idx: row.idx,
      type: row.type,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    } as MessagePart;
  }

  private mapMessage(row: MessageRow, parts: MessagePart[]): Message {
    return {
      id: row.id,
      agentId: row.agent_id,
      sessionId: row.session_id,
      role: row.role,
      status: row.status,
      clientMessageId: row.client_message_id,
      error: row.error,
      usage: parseJson<MessageUsage | null>(row.usage_json, null),
      createdAt: row.created_at,
      completedAt: row.completed_at,
      pinned: row.pinned_at !== null && row.pinned_at !== undefined,
      pinnedAt: row.pinned_at ?? null,
      parts,
    };
  }

  private partsForMessages(messageIds: string[]): Map<string, MessagePart[]> {
    const map = new Map<string, MessagePart[]>();
    if (messageIds.length === 0) return map;
    const placeholders = messageIds.map(() => '?').join(',');
    const rows = this.getAll<PartRow>(
      `SELECT * FROM parts WHERE message_id IN (${placeholders}) ORDER BY idx ASC, rowid ASC`,
      ...messageIds,
    );
    for (const row of rows) {
      const list = map.get(row.message_id) ?? [];
      list.push(this.mapPart(row));
      map.set(row.message_id, list);
    }
    return map;
  }

  createMessage(input: {
    id?: string;
    agentId: string;
    sessionId?: string | null;
    role: MessageRole;
    status: MessageStatus;
    clientMessageId?: string | null;
    error?: string | null;
    usage?: MessageUsage | null;
    createdAt?: string;
    completedAt?: string | null;
  }): Message {
    const id = input.id ?? randomId('msg');
    const ts = input.createdAt ?? nowIso();
    this.run(
      `INSERT INTO messages (id, agent_id, session_id, role, status, client_message_id, error, usage_json, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.agentId,
      input.sessionId ?? null,
      input.role,
      input.status,
      input.clientMessageId ?? null,
      input.error ?? null,
      input.usage ? JSON.stringify(input.usage) : null,
      ts,
      input.completedAt ?? null,
    );
    return this.getMessage(id)!;
  }

  getMessage(id: string): Message | null {
    const row = this.getOne<MessageRow>('SELECT * FROM messages WHERE id = ?', id);
    if (!row) return null;
    const parts = this.partsForMessages([row.id]).get(row.id) ?? [];
    return this.mapMessage(row, parts);
  }

  /* -------------------------------- pins --------------------------------- */

  listPinnedMessages(agentId: string, limit = MESSAGE_PINS_LIST_LIMIT): PinnedMessage[] {
    const capped = Math.min(Math.max(Math.floor(limit), 1), MESSAGE_PINS_LIST_LIMIT);
    const rows = this.getAll<MessageRow>(
      `SELECT * FROM messages
       WHERE agent_id = ? AND pinned_at IS NOT NULL
         AND role IN ('user', 'assistant')
         AND status IN ('completed', 'failed', 'cancelled')
       ORDER BY pinned_at DESC, rowid DESC LIMIT ?`,
      agentId,
      capped,
    );
    if (rows.length === 0) return [];
    const partsMap = this.partsForMessages(rows.map((r) => r.id));
    return rows.map((row) => {
      const message = this.mapMessage(row, partsMap.get(row.id) ?? []);
      const text = message.parts
        .filter((p): p is Extract<MessagePart, { type: 'text' }> => p.type === 'text')
        .map((p) => p.text)
        .join('\n')
        .trim();
      const files = message.parts
        .filter((p): p is Extract<MessagePart, { type: 'file' }> => p.type === 'file')
        .map((p) => p.name)
        .join(', ')
        .trim();
      return {
        messageId: message.id,
        author: message.role === 'user' ? 'user' : 'assistant',
        text: (text || files).slice(0, MESSAGE_PIN_TEXT_LIMIT),
        createdAt: message.createdAt,
        pinnedAt: message.pinnedAt!,
      };
    });
  }

  /** Returns `changed` only when the pin state actually changed. */
  setMessagePinned(
    agentId: string,
    messageId: string,
    pinned: boolean,
  ): 'changed' | 'unchanged' | 'not_found' | 'limit' {
    if (!pinned) {
      const res = this.run(
        'UPDATE messages SET pinned_at = NULL WHERE id = ? AND agent_id = ? AND pinned_at IS NOT NULL',
        messageId,
        agentId,
      );
      return res.changes > 0 ? 'changed' : 'unchanged';
    }
    const row = this.getOne<
      Pick<MessageRow, 'id' | 'agent_id' | 'role' | 'status' | 'pinned_at'>
    >(
      'SELECT id, agent_id, role, status, pinned_at FROM messages WHERE id = ? AND agent_id = ?',
      messageId,
      agentId,
    );
    if (!row) return 'not_found';
    if (row.pinned_at !== null) return 'unchanged';
    if (!isMessagePinnable({ role: row.role, status: row.status })) return 'not_found';
    const count = this.getOne<{ c: number }>(
      'SELECT COUNT(*) AS c FROM messages WHERE agent_id = ? AND pinned_at IS NOT NULL',
      agentId,
    );
    if (Number(count?.c ?? 0) >= MESSAGE_PINS_LIMIT) return 'limit';
    const res = this.run(
      'UPDATE messages SET pinned_at = ? WHERE id = ? AND agent_id = ? AND pinned_at IS NULL',
      nowIso(),
      messageId,
      agentId,
    );
    return res.changes > 0 ? 'changed' : 'unchanged';
  }

  findMessageByClientId(agentId: string, clientMessageId: string): Message | null {
    const row = this.getOne<MessageRow>(
      'SELECT * FROM messages WHERE agent_id = ? AND client_message_id = ?',
      agentId,
      clientMessageId,
    );
    if (!row) return null;
    const parts = this.partsForMessages([row.id]).get(row.id) ?? [];
    return this.mapMessage(row, parts);
  }

  listMessages(
    agentId: string,
    options: { limit?: number; beforeRowId?: number } = {},
  ): { messages: Message[]; hasMore: boolean; nextCursor: string | null } {
    const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
    let rows: MessageRow[];
    if (options.beforeRowId) {
      rows = this.getAll<MessageRow>(
        'SELECT rowid AS row_id, * FROM messages WHERE agent_id = ? AND rowid < ? ORDER BY rowid DESC LIMIT ?',
        agentId,
        options.beforeRowId,
        limit + 1,
      );
    } else {
      rows = this.getAll<MessageRow>(
        'SELECT rowid AS row_id, * FROM messages WHERE agent_id = ? ORDER BY rowid DESC LIMIT ?',
        agentId,
        limit + 1,
      );
    }
    const hasMore = rows.length > limit;
    const pageDesc = rows.slice(0, limit);
    const page = [...pageDesc].reverse();
    const partsMap = this.partsForMessages(page.map((r) => r.id));
    const messages = page.map((r) => this.mapMessage(r, partsMap.get(r.id) ?? []));
    const oldest = page[0];
    const nextCursor = hasMore && oldest ? String(oldest.row_id) : null;
    return { messages, hasMore, nextCursor };
  }

  getMessageRowId(id: string): number | null {
    const row = this.getOne<{ row_id: number }>('SELECT rowid AS row_id FROM messages WHERE id = ?', id);
    return row ? Number(row.row_id) : null;
  }

  /**
   * Searches terminal user/assistant messages of one agent by text content.
   * Results are newest-first; `beforeRowId` paginates using the rowid cursor.
   */
  searchMessages(
    agentId: string,
    rawQuery: string,
    options: { limit?: number; beforeRowId?: number } = {},
  ): { query: string; results: MessageSearchResult[]; hasMore: boolean; nextCursor: string | null } {
    const query = normalizeSearchQuery(rawQuery);
    const limit = Math.min(
      Math.max(Math.floor(options.limit ?? MESSAGE_SEARCH_DEFAULT_LIMIT), 1),
      MESSAGE_SEARCH_LIMIT_MAX,
    );
    if (!query) return { query, results: [], hasMore: false, nextCursor: null };
    const pattern = buildSearchLikePattern(query);
    const params: any[] = [agentId, pattern];
    let cursorClause = '';
    if (options.beforeRowId) {
      cursorClause = 'AND m.rowid < ?';
      params.push(options.beforeRowId);
    }
    params.push(limit + 1);
    const rows = this.getAll<MessageRow>(
      `SELECT m.rowid AS row_id, m.*
       FROM messages m
       WHERE m.agent_id = ?
         AND m.role IN ('user', 'assistant')
         AND m.status IN ('completed', 'failed', 'cancelled')
         AND EXISTS (
           SELECT 1 FROM parts p
           WHERE p.message_id = m.id
             AND p.type = 'text'
             AND ${NORMALIZED_TEXT_SQL} LIKE ? ESCAPE '\\'
         )
         ${cursorClause}
       ORDER BY m.rowid DESC
       LIMIT ?`,
      ...params,
    );
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const partsMap = this.partsForMessages(page.map((row) => row.id));
    const results: MessageSearchResult[] = page.map((row) => {
      const message = this.mapMessage(row, partsMap.get(row.id) ?? []);
      const text = message.parts
        .filter((part): part is Extract<MessagePart, { type: 'text' }> => part.type === 'text')
        .map((part) => part.text)
        .join('\n');
      return {
        messageId: message.id,
        author: message.role === 'user' ? 'user' : 'assistant',
        snippet: buildSearchSnippet(text, query),
        createdAt: message.createdAt,
      };
    });
    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? String(last.row_id) : null;
    return { query, results, hasMore, nextCursor };
  }

  updateMessage(
    id: string,
    patch: {
      status?: MessageStatus;
      sessionId?: string | null;
      error?: string | null;
      usage?: MessageUsage | null;
      completedAt?: string | null;
      clientMessageId?: string | null;
    },
  ): Message | null {
    const sets: string[] = [];
    const params: any[] = [];
    if (patch.status !== undefined) {
      sets.push('status = ?');
      params.push(patch.status);
    }
    if ('sessionId' in patch) {
      sets.push('session_id = ?');
      params.push(patch.sessionId ?? null);
    }
    if ('error' in patch) {
      sets.push('error = ?');
      params.push(patch.error ?? null);
    }
    if ('usage' in patch) {
      sets.push('usage_json = ?');
      params.push(patch.usage ? JSON.stringify(patch.usage) : null);
    }
    if ('completedAt' in patch) {
      sets.push('completed_at = ?');
      params.push(patch.completedAt ?? null);
    }
    if ('clientMessageId' in patch) {
      sets.push('client_message_id = ?');
      params.push(patch.clientMessageId ?? null);
    }
    if (sets.length > 0) {
      params.push(id);
      this.run(`UPDATE messages SET ${sets.join(', ')} WHERE id = ?`, ...params);
    }
    return this.getMessage(id);
  }

  /* -------------------------------- parts -------------------------------- */

  getPart(id: string): MessagePart | null {
    const row = this.getOne<PartRow>('SELECT * FROM parts WHERE id = ?', id);
    return row ? this.mapPart(row) : null;
  }

  listParts(messageId: string): MessagePart[] {
    return this.getAll<PartRow>('SELECT * FROM parts WHERE message_id = ? ORDER BY idx ASC, rowid ASC', messageId).map(
      (r) => this.mapPart(r),
    );
  }

  nextPartIdx(messageId: string): number {
    const row = this.getOne<{ max_idx: number | null }>('SELECT MAX(idx) AS max_idx FROM parts WHERE message_id = ?', messageId);
    return row?.max_idx === null || row?.max_idx === undefined ? 0 : Number(row.max_idx) + 1;
  }

  createPart(input: {
    id?: string;
    messageId: string;
    idx?: number;
    type: MessagePart['type'];
    payload: Record<string, any>;
  }): MessagePart {
    const id = input.id ?? randomId('part');
    const ts = nowIso();
    const idx = input.idx ?? this.nextPartIdx(input.messageId);
    this.run(
      'INSERT INTO parts (id, message_id, idx, type, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      input.messageId,
      idx,
      input.type,
      JSON.stringify(input.payload),
      ts,
      ts,
    );
    return this.getPart(id)!;
  }

  updatePartPayload(id: string, payload: Record<string, any>): MessagePart | null {
    const ts = nowIso();
    this.run('UPDATE parts SET payload_json = ?, updated_at = ? WHERE id = ?', JSON.stringify(payload), ts, id);
    return this.getPart(id);
  }

  findPartByType(messageId: string, type: MessagePart['type']): MessagePart | null {
    const row = this.getOne<PartRow>(
      'SELECT * FROM parts WHERE message_id = ? AND type = ? ORDER BY idx ASC LIMIT 1',
      messageId,
      type,
    );
    return row ? this.mapPart(row) : null;
  }

  /** Sets a tool_call part payload by merging new fields into the existing payload. */
  upsertToolCallPart(
    messageId: string,
    data: Partial<ToolCallData> & { toolCallId: string },
  ): { part: MessagePart; created: boolean } {
    const id = `tc_${data.toolCallId}`;
    const existing = this.getPart(id);
    if (existing && existing.type === 'tool_call') {
      const { id: _id, messageId: _m, idx: _i, type: _t, createdAt: _c, updatedAt: _u, ...rest } = existing as any;
      const merged: Record<string, any> = { ...rest };
      for (const [key, value] of Object.entries(data)) {
        if (value !== undefined) merged[key] = value;
      }
      const part = this.updatePartPayload(id, merged)!;
      return { part, created: false };
    }
    const payload: Record<string, any> = {
      toolCallId: data.toolCallId,
      name: data.name ?? 'tool',
      title: data.title ?? data.name ?? 'tool',
      kind: data.kind ?? 'other',
      status: data.status ?? 'pending',
      locations: data.locations ?? [],
    };
    if (data.rawInput !== undefined) payload.rawInput = data.rawInput;
    if (data.content !== undefined) payload.content = data.content;
    if (data.rawOutput !== undefined) payload.rawOutput = data.rawOutput;
    if (data.childSessionId !== undefined) payload.childSessionId = data.childSessionId;
    const part = this.createPart({ id, messageId, type: 'tool_call', payload });
    return { part, created: true };
  }

  /* ------------------------------ approvals ------------------------------ */

  private mapApproval(row: ApprovalRow): Approval {
    return {
      id: row.id,
      agentId: row.agent_id,
      messageId: row.message_id,
      toolCallId: row.tool_call_id,
      title: row.title,
      kind: row.kind,
      detail: parseJson<ApprovalDetail>(row.detail_json, {}),
      status: row.status,
      decision: row.decision,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
    };
  }

  createApproval(input: {
    id?: string;
    agentId: string;
    messageId: string | null;
    toolCallId: string;
    title: string;
    kind: string;
    detail: ApprovalDetail;
  }): Approval {
    const id = input.id ?? randomId('apr');
    this.run(
      `INSERT INTO approvals (id, agent_id, message_id, tool_call_id, title, kind, detail_json, status, decision, created_at, resolved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?, NULL)`,
      id,
      input.agentId,
      input.messageId,
      input.toolCallId,
      input.title,
      input.kind,
      JSON.stringify(input.detail),
      nowIso(),
    );
    return this.getApproval(id)!;
  }

  getApproval(id: string): Approval | null {
    const row = this.getOne<ApprovalRow>('SELECT * FROM approvals WHERE id = ?', id);
    return row ? this.mapApproval(row) : null;
  }

  listApprovals(filter: { agentId?: string; status?: ApprovalStatus; limit?: number } = {}): Approval[] {
    const where: string[] = [];
    const params: any[] = [];
    if (filter.agentId) {
      where.push('agent_id = ?');
      params.push(filter.agentId);
    }
    if (filter.status) {
      where.push('status = ?');
      params.push(filter.status);
    }
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 500);
    const sql = `SELECT * FROM approvals ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at ASC LIMIT ?`;
    params.push(limit);
    return this.getAll<ApprovalRow>(sql, ...params).map((r) => this.mapApproval(r));
  }

  resolveApprovalRow(id: string, status: ApprovalStatus, decision: ApprovalDecision | null): Approval | null {
    const ts = nowIso();
    this.run(
      "UPDATE approvals SET status = ?, decision = ?, resolved_at = ? WHERE id = ? AND status = 'pending'",
      status,
      decision,
      ts,
      id,
    );
    return this.getApproval(id);
  }

  cancelPendingApprovals(filter: { agentId?: string; messageId?: string }): Approval[] {
    const where = ["status = 'pending'"];
    const params: any[] = [];
    if (filter.agentId) {
      where.push('agent_id = ?');
      params.push(filter.agentId);
    }
    if (filter.messageId) {
      where.push('message_id = ?');
      params.push(filter.messageId);
    }
    const pending = this.getAll<ApprovalRow>(`SELECT * FROM approvals WHERE ${where.join(' AND ')}`, ...params);
    const resolved: Approval[] = [];
    const ts = nowIso();
    for (const row of pending) {
      this.run(
        "UPDATE approvals SET status = 'cancelled', decision = NULL, resolved_at = ? WHERE id = ? AND status = 'pending'",
        ts,
        row.id,
      );
      const updated = this.getApproval(row.id);
      if (updated) resolved.push(updated);
    }
    return resolved;
  }

  /* -------------------------------- queue -------------------------------- */

  private mapQueue(row: QueueRow): QueueItem {
    return {
      id: row.id,
      agentId: row.agent_id,
      messageId: row.message_id,
      text: row.text,
      state: row.state,
      createdAt: row.created_at,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      error: row.error,
    };
  }

  enqueue(input: { agentId: string; messageId: string; text: string; attachments?: FileRef[] }): QueueItem {
    const id = randomId('q');
    this.run(
      `INSERT INTO queue (id, agent_id, message_id, text, attachments_json, state, created_at)
       VALUES (?, ?, ?, ?, ?, 'queued', ?)`,
      id,
      input.agentId,
      input.messageId,
      input.text,
      JSON.stringify(input.attachments ?? []),
      nowIso(),
    );
    return this.getQueueItem(id)!;
  }

  getQueueItem(id: string): QueueItem | null {
    const row = this.getOne<QueueRow>('SELECT * FROM queue WHERE id = ?', id);
    return row ? this.mapQueue(row) : null;
  }

  getQueueAttachments(id: string): FileRef[] {
    const row = this.getOne<{ attachments_json: string }>('SELECT attachments_json FROM queue WHERE id = ?', id);
    return parseJson<FileRef[]>(row?.attachments_json, []);
  }

  listQueue(agentId: string, states: QueueState[] = ['queued']): QueueItem[] {
    const placeholders = states.map(() => '?').join(',');
    return this.getAll<QueueRow>(
      `SELECT * FROM queue WHERE agent_id = ? AND state IN (${placeholders}) ORDER BY rowid ASC`,
      agentId,
      ...states,
    ).map((r) => this.mapQueue(r));
  }

  listQueueByState(states: QueueState[]): QueueItem[] {
    const placeholders = states.map(() => '?').join(',');
    return this.getAll<QueueRow>(`SELECT * FROM queue WHERE state IN (${placeholders}) ORDER BY rowid ASC`, ...states).map(
      (r) => this.mapQueue(r),
    );
  }

  nextQueuedItem(agentId: string): QueueItem | null {
    const row = this.getOne<QueueRow>(
      "SELECT * FROM queue WHERE agent_id = ? AND state = 'queued' ORDER BY rowid ASC LIMIT 1",
      agentId,
    );
    return row ? this.mapQueue(row) : null;
  }

  markQueueRunning(id: string): QueueItem | null {
    this.run("UPDATE queue SET state = 'running', started_at = ? WHERE id = ?", nowIso(), id);
    return this.getQueueItem(id);
  }

  finishQueueItem(id: string, state: Exclude<QueueState, 'queued' | 'running'>, error?: string | null): QueueItem | null {
    this.run('UPDATE queue SET state = ?, finished_at = ?, error = ? WHERE id = ?', state, nowIso(), error ?? null, id);
    return this.getQueueItem(id);
  }

  cancelQueuedItems(agentId: string, id?: string): QueueItem[] {
    const rows = id
      ? this.getAll<QueueRow>("SELECT * FROM queue WHERE id = ? AND agent_id = ? AND state = 'queued'", id, agentId)
      : this.getAll<QueueRow>("SELECT * FROM queue WHERE agent_id = ? AND state = 'queued' ORDER BY rowid ASC", agentId);
    const ts = nowIso();
    const out: QueueItem[] = [];
    for (const row of rows) {
      this.run("UPDATE queue SET state = 'cancelled', finished_at = ? WHERE id = ? AND state = 'queued'", ts, row.id);
      const item = this.getQueueItem(row.id);
      if (item) out.push(item);
    }
    return out;
  }

  /* -------------------------------- events ------------------------------- */

  insertEvent(type: string, agentId: string | null, data: unknown, ts: string): number {
    const res = this.run(
      'INSERT INTO events (type, agent_id, data_json, ts) VALUES (?, ?, ?, ?)',
      type,
      agentId,
      JSON.stringify(data ?? null),
      ts,
    );
    return Number(res.lastInsertRowid);
  }

  listEventsSince(sinceSeq: number, limit = 200): Array<{ seq: number; type: string; agentId?: string; data: any; ts: string }> {
    const rows = this.getAll<{ seq: number; type: string; agent_id: string | null; data_json: string; ts: string }>(
      'SELECT * FROM events WHERE seq > ? ORDER BY seq ASC LIMIT ?',
      sinceSeq,
      Math.min(Math.max(limit, 1), 1000),
    );
    return rows.map((r) => ({
      seq: r.seq,
      type: r.type,
      agentId: r.agent_id ?? undefined,
      data: parseJson<any>(r.data_json, null),
      ts: r.ts,
    }));
  }

  lastEventSeq(): number {
    const row = this.getOne<{ seq: number | null }>('SELECT MAX(seq) AS seq FROM events');
    return row?.seq ? Number(row.seq) : 0;
  }

  pruneEvents(keep = 5000): void {
    const last = this.lastEventSeq();
    if (last <= keep) return;
    this.run('DELETE FROM events WHERE seq <= ?', last - keep);
  }

  /* ------------------------------ recovery ------------------------------- */

  /** Called on host startup: turns interrupted by a crash/restart are failed cleanly. */
  recoverInterrupted(): { queue: number; messages: number; approvals: number } {
    const ts = nowIso();
    const queueRows = this.getAll<QueueRow>("SELECT * FROM queue WHERE state = 'running'");
    for (const row of queueRows) {
      this.run(
        "UPDATE queue SET state = 'failed', finished_at = ?, error = 'Host restarted while processing' WHERE id = ?",
        ts,
        row.id,
      );
      this.run(
        "UPDATE messages SET status = 'failed', error = 'Host restarted while processing', completed_at = ? WHERE id = ? AND role = 'user' AND status IN ('queued', 'sent')",
        ts,
        row.message_id,
      );
    }
    const streaming = this.getAll<MessageRow>("SELECT * FROM messages WHERE role = 'assistant' AND status = 'streaming'");
    for (const row of streaming) {
      this.run(
        "UPDATE messages SET status = 'failed', error = 'Host restarted while generating', completed_at = ? WHERE id = ?",
        ts,
        row.id,
      );
      const errorPart = this.findPartByType(row.id, 'error');
      if (!errorPart) {
        this.createPart({
          messageId: row.id,
          type: 'error',
          payload: { message: 'Host restarted while generating' },
        });
      }
      this.run("UPDATE messages SET status = 'failed', error = 'Host restarted while generating', completed_at = ? WHERE id = ?", ts, row.id);
    }
    // user messages that were sent right before a crash stay 'sent'; queued ones remain queued.
    const approvals = this.cancelPendingApprovals({});
    return { queue: queueRows.length, messages: streaming.length, approvals: approvals.length };
  }

  /* Debug/stats helpers */
  count(table: 'agents' | 'messages' | 'events' | 'approvals' | 'queue'): number {
    const row = this.getOne<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table}`);
    return Number(row?.c ?? 0);
  }
}

export type { FilePart, FileRef, MessageUsage, ToolLocation };
export { randomId };
