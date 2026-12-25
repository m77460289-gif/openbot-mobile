import { describe, expect, test } from 'bun:test';
import type { FileRef } from '@openbot-mobile/contracts';
import {
  DRAFT_KEY_PREFIX,
  LEGACY_DRAFT_KEY_PREFIX,
  decodeDraft,
  draftKey,
  draftsEqual,
  encodeDraft,
  isEmptyDraft,
  legacyDraftKey,
  readDraftStorage,
  sanitizeAttachments,
} from '../src/lib/drafts';

const pdf: FileRef = {
  path: 'uploads/report.pdf',
  name: 'report.pdf',
  mime: 'application/pdf',
  size: 2048,
};

describe('draft keys', () => {
  test('uses distinct versioned and legacy keys per agent', () => {
    expect(draftKey('ag_1')).toBe(`${DRAFT_KEY_PREFIX}:ag_1`);
    expect(legacyDraftKey('ag_1')).toBe(`${LEGACY_DRAFT_KEY_PREFIX}:ag_1`);
    expect(draftKey('ag_1')).not.toBe(legacyDraftKey('ag_1'));
    expect(draftKey('ag_1')).not.toBe(draftKey('ag_2'));
    expect(draftKey('ag:1')).toBe('composer.draft.v1:ag:1');
  });
});

describe('encodeDraft / decodeDraft', () => {
  test('returns null for empty drafts without writing kv', () => {
    expect(isEmptyDraft({ text: '   \n', attachments: [] })).toBe(true);
    expect(encodeDraft({ text: '   \n', attachments: [] })).toBeNull();
    expect(encodeDraft({ text: '', attachments: [] })).toBeNull();
    expect(decodeDraft(null)).toBeNull();
    expect(decodeDraft('')).toBeNull();
  });

  test('round-trips text and attachments with a versioned envelope', () => {
    const raw = encodeDraft(
      { text: '  hello\nworld  ', attachments: [pdf] },
      new Date('2026-12-25T10:00:00.000Z'),
    );
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed).toEqual({
      version: 1,
      text: '  hello\nworld  ',
      attachments: [pdf],
      updatedAt: '2026-12-25T10:00:00.000Z',
    });
    expect(decodeDraft(raw)).toEqual({ text: '  hello\nworld  ', attachments: [pdf] });
  });

  test('supports attachment-only drafts and drops invalid attachments before deciding emptiness', () => {
    const raw = encodeDraft({
      text: '',
      attachments: [{ ...pdf, path: '' }, { ...pdf, name: '' }, pdf],
    });
    expect(decodeDraft(raw)).toEqual({ text: '', attachments: [pdf] });
    expect(encodeDraft({ text: '', attachments: [{ ...pdf, path: '' }] })).toBeNull();
  });

  test('decodes the legacy unversioned shape and rejects unknown versions', () => {
    const legacy = JSON.stringify({ text: 'old draft', attachments: [pdf] });
    expect(decodeDraft(legacy)).toEqual({ text: 'old draft', attachments: [pdf] });
    const future = JSON.stringify({ version: 2, text: 'future', attachments: [] });
    expect(decodeDraft(future)).toBeNull();
    expect(decodeDraft(JSON.stringify({ version: '1', text: 'bad', attachments: [] }))).toBeNull();
  });

  test('rejects malformed JSON, non-objects, wrong shapes and empty payloads', () => {
    expect(decodeDraft('{')).toBeNull();
    expect(decodeDraft('null')).toBeNull();
    expect(decodeDraft('[]')).toBeNull();
    expect(decodeDraft('"text"')).toBeNull();
    expect(decodeDraft(JSON.stringify({ version: 1, text: 42, attachments: [] }))).toBeNull();
    expect(decodeDraft(JSON.stringify({ version: 1, text: '  ', attachments: [] }))).toBeNull();
    expect(decodeDraft(JSON.stringify({ version: 1, text: 'ok', attachments: 'nope' }))).toEqual({
      text: 'ok',
      attachments: [],
    });
  });

  test('sanitizes attachment fields and drops non-integer/negative sizes', () => {
    expect(
      sanitizeAttachments([
        null,
        'x',
        { path: 'uploads/a.bin', name: 'a.bin' },
        { path: 'uploads/b.png', name: 'b.png', mime: 'image/png', size: -1 },
        { path: 'uploads/c.txt', name: 'c.txt', mime: 'text/plain', size: Infinity },
        { path: 'uploads/d.txt', name: 'd.txt', mime: 'text/plain', size: 0 },
      ]),
    ).toEqual([
      { path: 'uploads/a.bin', name: 'a.bin', mime: 'application/octet-stream' },
      { path: 'uploads/b.png', name: 'b.png', mime: 'image/png' },
      { path: 'uploads/c.txt', name: 'c.txt', mime: 'text/plain' },
      { path: 'uploads/d.txt', name: 'd.txt', mime: 'text/plain', size: 0 },
    ]);
  });
});

describe('readDraftStorage', () => {
  const current = encodeDraft({ text: 'current', attachments: [] })!;
  const legacy = JSON.stringify({ text: 'legacy', attachments: [pdf] });

  test('prefers the versioned key when both exist', () => {
    expect(readDraftStorage(current, legacy)).toEqual({
      draft: { text: 'current', attachments: [] },
      source: 'current',
    });
  });

  test('reports legacy source when only the legacy key is valid', () => {
    expect(readDraftStorage(null, legacy)).toEqual({
      draft: { text: 'legacy', attachments: [pdf] },
      source: 'legacy',
    });
    expect(readDraftStorage('{broken', legacy).source).toBe('legacy');
  });

  test('ignores corrupt keys and reports none', () => {
    expect(readDraftStorage('{broken', null)).toEqual({ draft: null, source: 'none' });
    expect(readDraftStorage('', legacy)).toEqual({
      draft: { text: 'legacy', attachments: [pdf] },
      source: 'legacy',
    });
    expect(readDraftStorage(null, 'not-json')).toEqual({ draft: null, source: 'none' });
  });
});

describe('draftsEqual', () => {
  test('compares text, order and attachment metadata', () => {
    expect(draftsEqual({ text: 'a', attachments: [pdf] }, { text: 'a', attachments: [{ ...pdf }] })).toBe(true);
    expect(draftsEqual({ text: 'a', attachments: [] }, { text: 'a ', attachments: [] })).toBe(false);
    expect(draftsEqual({ text: '', attachments: [pdf] }, { text: '', attachments: [pdf, pdf] })).toBe(false);
    expect(
      draftsEqual({ text: '', attachments: [pdf] }, { text: '', attachments: [{ ...pdf, size: 1 }] }),
    ).toBe(false);
    expect(
      draftsEqual(
        { text: '', attachments: [{ path: 'uploads/x', name: 'x', mime: 'text/plain' }] },
        { text: '', attachments: [{ path: 'uploads/x', name: 'x', mime: 'text/plain', size: 0 }] },
      ),
    ).toBe(false);
    expect(
      draftsEqual(
        { text: '', attachments: [{ path: 'uploads/x', name: 'x', mime: 'text/plain' }] },
        { text: '', attachments: [{ path: 'uploads/x', name: 'x', mime: 'text/plain' }] },
      ),
    ).toBe(true);
  });
});
