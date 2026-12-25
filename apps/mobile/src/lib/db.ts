import * as SQLite from 'expo-sqlite';
import type { Agent, Approval, Message, PinnedMessage } from '@openbot-mobile/contracts';
import {
  DRAFT_KEY_PREFIX,
  LEGACY_DRAFT_KEY_PREFIX,
  decodeDraft,
  draftKey,
  draftsEqual,
  encodeDraft,
  legacyDraftKey,
  readDraftStorage,
  type ComposerDraft,
} from './drafts';
import { CHAT_STATE_KEY } from './unread';
import type { OutboxItem } from './types';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('openbot-mobile.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS kv (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cached_agents (
          id TEXT PRIMARY KEY NOT NULL,
          json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cached_messages (
          id TEXT PRIMARY KEY NOT NULL,
          agent_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          json TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_cached_messages_agent ON cached_messages(agent_id);
        CREATE TABLE IF NOT EXISTS cached_approvals (
          id TEXT PRIMARY KEY NOT NULL,
          agent_id TEXT NOT NULL,
          json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cached_pins (
          agent_id TEXT PRIMARY KEY NOT NULL,
          json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS outbox (
          client_message_id TEXT PRIMARY KEY NOT NULL,
          agent_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          json TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

/* ---------------------------------- kv ----------------------------------- */

export async function kvGet(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
  return row?.value ?? null;
}

export async function kvSet(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}

export async function kvDelete(key: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM kv WHERE key = ?', key);
}

export async function kvGetJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await kvGet(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function kvSetJson(key: string, value: unknown): Promise<void> {
  try {
    await kvSet(key, JSON.stringify(value));
  } catch {
    /* ignore cache write errors */
  }
}

/* ------------------------------ chat drafts ------------------------------ */

export async function loadComposerDraft(agentId: string): Promise<ComposerDraft | null> {
  try {
    const key = draftKey(agentId);
    const legacy = legacyDraftKey(agentId);
    const currentRaw = await kvGet(key);
    const legacyRaw = await kvGet(legacy);
    const { draft, source } = readDraftStorage(currentRaw, legacyRaw);
    if (!draft) {
      if (currentRaw) await kvDelete(key);
      if (legacyRaw) await kvDelete(legacy);
      return null;
    }
    if (source === 'legacy') {
      const encoded = encodeDraft(draft);
      if (encoded) await kvSet(key, encoded);
      await kvDelete(legacy);
    }
    return draft;
  } catch {
    return null;
  }
}

export async function saveComposerDraft(agentId: string, draft: ComposerDraft): Promise<void> {
  try {
    const encoded = encodeDraft(draft);
    if (encoded === null) {
      await deleteComposerDraft(agentId);
      return;
    }
    await kvSet(draftKey(agentId), encoded);
  } catch {
    /* ignore draft write errors */
  }
}

export async function deleteComposerDraft(agentId: string): Promise<void> {
  try {
    await kvDelete(draftKey(agentId));
    await kvDelete(legacyDraftKey(agentId));
  } catch {
    /* ignore */
  }
}

/** Deletes a draft only when kv still holds this exact snapshot (guards newer edits after a pending send). */
export async function deleteComposerDraftIfMatches(
  agentId: string,
  expected: ComposerDraft,
): Promise<void> {
  try {
    const stored = decodeDraft(await kvGet(draftKey(agentId)));
    if (!stored || !draftsEqual(stored, expected)) return;
    await kvDelete(draftKey(agentId));
    await kvDelete(legacyDraftKey(agentId));
  } catch {
    /* ignore */
  }
}

/* -------------------------------- agents --------------------------------- */

export async function cacheAgents(agents: Agent[]): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync('DELETE FROM cached_agents');
    for (const agent of agents) {
      await db.runAsync('INSERT OR REPLACE INTO cached_agents (id, json) VALUES (?, ?)', agent.id, JSON.stringify(agent));
    }
  } catch {
    /* ignore */
  }
}

export async function loadCachedAgents(): Promise<Agent[]> {
  try {
    const db = await getDb();
    const rows = await db.getAllAsync<{ json: string }>('SELECT json FROM cached_agents ORDER BY rowid ASC');
    return rows.map((r) => JSON.parse(r.json) as Agent);
  } catch {
    return [];
  }
}

/* ------------------------------- messages -------------------------------- */

export async function cacheMessages(agentId: string, messages: Message[], keep = 60): Promise<void> {
  try {
    const db = await getDb();
    const slice = messages.slice(-keep);
    await db.runAsync('DELETE FROM cached_messages WHERE agent_id = ?', agentId);
    for (const message of slice) {
      await db.runAsync(
        'INSERT OR REPLACE INTO cached_messages (id, agent_id, created_at, json) VALUES (?, ?, ?, ?)',
        message.id,
        agentId,
        message.createdAt,
        JSON.stringify(message),
      );
    }
  } catch {
    /* ignore */
  }
}

export async function loadCachedMessages(agentId: string, limit = 50): Promise<Message[]> {
  try {
    const db = await getDb();
    const rows = await db.getAllAsync<{ json: string }>(
      'SELECT json FROM cached_messages WHERE agent_id = ? ORDER BY rowid DESC LIMIT ?',
      agentId,
      limit,
    );
    return rows.reverse().map((r) => JSON.parse(r.json) as Message);
  } catch {
    return [];
  }
}

export async function clearCachedMessages(): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync('DELETE FROM cached_messages');
  } catch {
    /* ignore */
  }
}

/* ------------------------------- approvals ------------------------------- */

export async function cacheApprovals(approvals: Approval[]): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync('DELETE FROM cached_approvals');
    for (const approval of approvals) {
      await db.runAsync(
        'INSERT OR REPLACE INTO cached_approvals (id, agent_id, json) VALUES (?, ?, ?)',
        approval.id,
        approval.agentId,
        JSON.stringify(approval),
      );
    }
  } catch {
    /* ignore */
  }
}

export async function loadCachedApprovals(): Promise<Approval[]> {
  try {
    const db = await getDb();
    const rows = await db.getAllAsync<{ json: string }>('SELECT json FROM cached_approvals ORDER BY rowid ASC');
    return rows.map((r) => JSON.parse(r.json) as Approval);
  } catch {
    return [];
  }
}

/* --------------------------------- pins ---------------------------------- */

export async function cachePins(agentId: string, pins: PinnedMessage[]): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(
      'INSERT INTO cached_pins (agent_id, json) VALUES (?, ?) ON CONFLICT(agent_id) DO UPDATE SET json = excluded.json',
      agentId,
      JSON.stringify(pins),
    );
  } catch {
    /* ignore */
  }
}

export async function loadCachedPins(agentId: string): Promise<PinnedMessage[]> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ json: string }>(
      'SELECT json FROM cached_pins WHERE agent_id = ?',
      agentId,
    );
    return row ? (JSON.parse(row.json) as PinnedMessage[]) : [];
  } catch {
    return [];
  }
}

export async function clearCachedPins(agentId: string): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync('DELETE FROM cached_pins WHERE agent_id = ?', agentId);
  } catch {
    /* ignore */
  }
}

/* --------------------------------- outbox -------------------------------- */

export async function outboxLoad(): Promise<OutboxItem[]> {
  try {
    const db = await getDb();
    const rows = await db.getAllAsync<{ json: string }>('SELECT json FROM outbox ORDER BY rowid ASC');
    return rows.map((r) => JSON.parse(r.json) as OutboxItem);
  } catch {
    return [];
  }
}

export async function outboxPut(item: OutboxItem): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO outbox (client_message_id, agent_id, created_at, json) VALUES (?, ?, ?, ?)',
      item.clientMessageId,
      item.agentId,
      item.createdAt,
      JSON.stringify(item),
    );
  } catch {
    /* ignore */
  }
}

export async function outboxDelete(clientMessageId: string): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync('DELETE FROM outbox WHERE client_message_id = ?', clientMessageId);
  } catch {
    /* ignore */
  }
}

/* --------------------------------- cache --------------------------------- */

export async function clearAllCache(): Promise<void> {
  try {
    const db = await getDb();
    await db.execAsync(
      'DELETE FROM cached_agents; DELETE FROM cached_messages; DELETE FROM cached_approvals; DELETE FROM cached_pins;',
    );
  } catch {
    /* ignore */
  }
}

/** Wipes everything that belongs to a specific host (used when switching hosts or disconnecting). */
export async function clearHostData(): Promise<void> {
  try {
    const db = await getDb();
    await db.execAsync(
      'DELETE FROM cached_agents; DELETE FROM cached_messages; DELETE FROM cached_approvals; DELETE FROM cached_pins; DELETE FROM outbox;',
    );
    await db.runAsync(
      'DELETE FROM kv WHERE key LIKE ? OR key LIKE ?',
      `${DRAFT_KEY_PREFIX}:%`,
      `${LEGACY_DRAFT_KEY_PREFIX}:%`,
    );
    await db.runAsync('DELETE FROM kv WHERE key = ?', CHAT_STATE_KEY);
  } catch {
    /* ignore */
  }
}

export async function getCacheStats(): Promise<{ agents: number; messages: number }> {
  try {
    const db = await getDb();
    const a = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM cached_agents');
    const m = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM cached_messages');
    return { agents: a?.c ?? 0, messages: m?.c ?? 0 };
  } catch {
    return { agents: 0, messages: 0 };
  }
}
