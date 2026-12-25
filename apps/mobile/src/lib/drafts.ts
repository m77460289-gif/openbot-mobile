import type { FileRef } from '@openbot-mobile/contracts';

/** Versioned kv key prefix for per-agent Composer drafts. */
export const DRAFT_KEY_PREFIX = 'composer.draft.v1';
/** Unversioned key prefix kept only for safe migration of legacy drafts. */
export const LEGACY_DRAFT_KEY_PREFIX = 'composer.draft';
export const DRAFT_VERSION = 1 as const;

export interface ComposerDraft {
  text: string;
  attachments: FileRef[];
}

interface StoredComposerDraft extends ComposerDraft {
  version: typeof DRAFT_VERSION;
  updatedAt: string;
}

export function draftKey(agentId: string): string {
  return `${DRAFT_KEY_PREFIX}:${agentId}`;
}

export function legacyDraftKey(agentId: string): string {
  return `${LEGACY_DRAFT_KEY_PREFIX}:${agentId}`;
}

export function isEmptyDraft(draft: ComposerDraft): boolean {
  return draft.text.trim().length === 0 && draft.attachments.length === 0;
}

/** Keeps only well-formed file references so corrupted kv data cannot crash the Composer. */
export function sanitizeAttachments(value: unknown): FileRef[] {
  if (!Array.isArray(value)) return [];
  const result: FileRef[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const path = typeof record.path === 'string' ? record.path : '';
    const name = typeof record.name === 'string' ? record.name : '';
    if (!path || !name) continue;
    const mime =
      typeof record.mime === 'string' && record.mime
        ? record.mime
        : 'application/octet-stream';
    const size =
      typeof record.size === 'number' && Number.isFinite(record.size) && record.size >= 0
        ? record.size
        : undefined;
    result.push({ path, name, mime, ...(size !== undefined ? { size } : {}) });
  }
  return result;
}

export function encodeDraft(draft: ComposerDraft, now: Date = new Date()): string | null {
  const attachments = sanitizeAttachments(draft.attachments);
  if (draft.text.trim().length === 0 && attachments.length === 0) return null;
  const stored: StoredComposerDraft = {
    version: DRAFT_VERSION,
    text: draft.text,
    attachments,
    updatedAt: now.toISOString(),
  };
  return JSON.stringify(stored);
}

export function decodeDraft(raw: string | null | undefined): ComposerDraft | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  // Accept the legacy unversioned object, reject unknown/future versions.
  if (record.version !== undefined && record.version !== DRAFT_VERSION) return null;
  const text = typeof record.text === 'string' ? record.text : '';
  const attachments = sanitizeAttachments(record.attachments);
  const draft: ComposerDraft = { text, attachments };
  return isEmptyDraft(draft) ? null : draft;
}

export interface DraftStorageRead {
  draft: ComposerDraft | null;
  source: 'current' | 'legacy' | 'none';
}

/** Prefers the versioned key, falls back to the legacy key for one-time migration. */
export function readDraftStorage(
  currentRaw: string | null | undefined,
  legacyRaw: string | null | undefined,
): DraftStorageRead {
  const current = decodeDraft(currentRaw);
  if (current) return { draft: current, source: 'current' };
  const legacy = decodeDraft(legacyRaw);
  if (legacy) return { draft: legacy, source: 'legacy' };
  return { draft: null, source: 'none' };
}

export function draftsEqual(a: ComposerDraft, b: ComposerDraft): boolean {
  if (a.text !== b.text) return false;
  if (a.attachments.length !== b.attachments.length) return false;
  return a.attachments.every((file, index) => {
    const other = b.attachments[index]!;
    return (
      file.path === other.path &&
      file.name === other.name &&
      file.mime === other.mime &&
      (file.size ?? null) === (other.size ?? null)
    );
  });
}
