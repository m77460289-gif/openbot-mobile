import { Database } from 'bun:sqlite';

/**
 * Schema migrations. Each entry bumps PRAGMA user_version by one.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE agents (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL,
    color TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT 'opencode',
    model TEXT,
    effort TEXT,
    mode TEXT,
    approval_mode TEXT NOT NULL DEFAULT 'ask',
    workspace TEXT NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL UNIQUE REFERENCES agents(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    provider_session_id TEXT NOT NULL,
    cwd TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT NOT NULL
  );

  CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    session_id TEXT,
    role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
    status TEXT NOT NULL,
    client_message_id TEXT,
    error TEXT,
    usage_json TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
  );
  CREATE UNIQUE INDEX idx_messages_client ON messages(agent_id, client_message_id) WHERE client_message_id IS NOT NULL;
  CREATE INDEX idx_messages_agent ON messages(agent_id);

  CREATE TABLE parts (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_parts_message ON parts(message_id, idx);

  CREATE TABLE approvals (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    message_id TEXT,
    tool_call_id TEXT NOT NULL,
    title TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT '',
    detail_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    decision TEXT,
    created_at TEXT NOT NULL,
    resolved_at TEXT
  );
  CREATE INDEX idx_approvals_agent ON approvals(agent_id, status);

  CREATE TABLE queue (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    text TEXT NOT NULL DEFAULT '',
    attachments_json TEXT NOT NULL DEFAULT '[]',
    state TEXT NOT NULL DEFAULT 'queued',
    created_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT,
    error TEXT
  );
  CREATE INDEX idx_queue_agent ON queue(agent_id, state);

  CREATE TABLE events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    agent_id TEXT,
    data_json TEXT NOT NULL,
    ts TEXT NOT NULL
  );

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  `
  ALTER TABLE messages ADD COLUMN pinned_at TEXT;
  CREATE INDEX idx_messages_agent_pinned ON messages(agent_id, pinned_at) WHERE pinned_at IS NOT NULL;
  `,
];

export function openDatabase(file: string): Database {
  const db = new Database(file, { create: true });
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA synchronous = NORMAL;');
  migrate(db);
  return db;
}

export function migrate(db: Database): void {
  const row = db.query('PRAGMA user_version').get() as { user_version?: number } | null;
  let version = Number(row?.user_version ?? 0);
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version]!;
    const next = version + 1;
    db.transaction(() => {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${next}`);
    })();
    version = next;
  }
}

export function schemaVersion(db: Database): number {
  const row = db.query('PRAGMA user_version').get() as { user_version?: number } | null;
  return Number(row?.user_version ?? 0);
}
