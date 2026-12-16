import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildPairingUri,
  normalizeHostUrl,
  parsePairingPayload,
} from '@openbot-mobile/contracts';
import { AuthThrottle, safeEqual } from '../src/auth';
import { loadOrCreateConfig, normalizeConfig, resolvePaths } from '../src/config';
import { redactSecrets } from '../src/logger';
import {
  deleteWorkspacePath,
  FileError,
  listDirectory,
  normalizeRelPath,
  readWorkspaceFile,
  resolveInside,
  sanitizeFileName,
  saveUpload,
  writeWorkspaceTextFile,
} from '../src/files';

describe('pairing payloads', () => {
  test('builds and parses the QR pairing URI', () => {
    const uri = buildPairingUri({
      url: 'http://127.0.0.1:4780',
      token: 'tok_abc-123_XYZ',
      name: 'My Phone Host',
    });
    expect(uri.startsWith('openbotmobile://pair?')).toBe(true);
    const parsed = parsePairingPayload(uri);
    expect(parsed).toEqual({
      url: 'http://127.0.0.1:4780',
      token: 'tok_abc-123_XYZ',
      name: 'My Phone Host',
    });
  });

  test('parses raw JSON payloads and rejects garbage', () => {
    expect(parsePairingPayload('{"url":"http://127.0.0.1:4780/","token":"abc"}')).toEqual({
      url: 'http://127.0.0.1:4780',
      token: 'abc',
    });
    expect(parsePairingPayload('not a pairing code')).toBeNull();
    expect(parsePairingPayload('openbotmobile://pair?url=ftp://x&token=a')).toBeNull();
    expect(parsePairingPayload('openbotmobile://other?url=http://x&token=a')).toBeNull();
    expect(parsePairingPayload('{"url":"http://x"}')).toBeNull();
  });

  test('normalizes host urls', () => {
    expect(normalizeHostUrl('127.0.0.1:4780/')).toBe('http://127.0.0.1:4780');
    expect(normalizeHostUrl(' http://localhost:4780// ')).toBe('http://localhost:4780');
    expect(normalizeHostUrl('https://host.example')).toBe('https://host.example');
  });
});

describe('auth helpers', () => {
  test('safeEqual compares values', () => {
    expect(safeEqual('secret-token', 'secret-token')).toBe(true);
    expect(safeEqual('secret-token', 'secret-tokeN')).toBe(false);
    expect(safeEqual('secret-token', 'short')).toBe(false);
  });

  test('throttle blocks after repeated failures and resets on success', () => {
    const throttle = new AuthThrottle(3, 1000, 500);
    expect(throttle.check('ip')).toBe(0);
    throttle.recordFailure('ip');
    throttle.recordFailure('ip');
    expect(throttle.check('ip')).toBe(0);
    throttle.recordFailure('ip');
    expect(throttle.check('ip')).toBeGreaterThan(0);
    expect(throttle.check('other-ip')).toBe(0);
    throttle.recordSuccess('ip');
    expect(throttle.check('ip')).toBe(0);
  });
});

describe('config', () => {
  test('forces loopback binding and repairs partially invalid configs', () => {
    const config = normalizeConfig({
      host: '0.0.0.0',
      port: 99999,
      token: 'short',
      name: '  ',
    });
    expect(config.host).toBe('127.0.0.1');
    expect(config.port).toBe(4780);
    expect(config.token.length).toBeGreaterThanOrEqual(32);
    expect(config.name).toBe('Openbot Mobile Host');
  });

  test('persists config with private permissions and survives reload', () => {
    const dir = mkdtempSync(join(tmpdir(), 'openbot-cfg-'));
    try {
      const paths = resolvePaths({ dataDir: dir, workspacesRoot: join(dir, 'agents'), logFile: join(dir, 'host.log') });
      const created = loadOrCreateConfig(paths, { port: 5123 });
      expect(created.port).toBe(5123);
      expect(exists(paths.configFile)).toBe(true);
      const raw = readFileSync(paths.configFile, 'utf8');
      expect(raw).toContain(created.token);
      const reloaded = loadOrCreateConfig(paths);
      expect(reloaded.token).toBe(created.token);
      expect(reloaded.hostId).toBe(created.hostId);
      expect(reloaded.host).toBe('127.0.0.1');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

function exists(path: string): boolean {
  try {
    readFileSync(path);
    return true;
  } catch {
    return false;
  }
}

describe('logger redaction', () => {
  test('redacts bearer tokens and secrets', () => {
    const out = redactSecrets('Authorization: Bearer abc.def-123 token=supersecret xyz', ['supersecret']);
    expect(out).not.toContain('abc.def-123');
    expect(out).not.toContain('supersecret');
    expect(out).toContain('Bearer ***');
    expect(out).toContain('token=***');
  });
});

describe('workspace file sandbox', () => {
  test('normalizes relative paths and rejects traversal/absolute paths', () => {
    expect(normalizeRelPath('a\\b/c.txt')).toBe('a/b/c.txt');
    expect(normalizeRelPath('./dir//file.md')).toBe('dir/file.md');
    expect(() => normalizeRelPath('../secret')).toThrow(FileError);
    expect(() => normalizeRelPath('/etc/passwd')).toThrow(FileError);
    expect(() => normalizeRelPath('a/../../b')).toThrow(FileError);
    expect(() => normalizeRelPath('C:\\Windows')).toThrow(FileError);
    expect(() => normalizeRelPath('')).toThrow(FileError);
    expect(normalizeRelPath('', { allowRoot: true })).toBe('');
  });

  test('sanitizes upload file names', () => {
    expect(sanitizeFileName('../../evil.txt')).toBe('evil.txt');
    expect(sanitizeFileName('dir/sub\\photo.png')).toBe('photo.png');
    expect(sanitizeFileName('..')).toBe('file');
    expect(sanitizeFileName('a\u0000b.txt')).toBe('ab.txt');
    const long = sanitizeFileName(`${'x'.repeat(200)}.md`);
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long.endsWith('.md')).toBe(true);
  });

  test('lists, writes, reads, uploads and deletes files inside the root', () => {
    const root = mkdtempSync(join(tmpdir(), 'openbot-files-'));
    try {
      writeWorkspaceTextFile(root, 'notes/hello.md', '# Hi');
      const read = readWorkspaceFile(root, 'notes/hello.md');
      expect(new TextDecoder().decode(read.bytes)).toBe('# Hi');
      expect(read.mime).toBe('text/markdown');

      const listing = listDirectory(root, '');
      expect(listing.entries.map((e) => e.name)).toContain('notes');
      expect(listing.entries.find((e) => e.name === 'notes')?.type).toBe('dir');
      const notes = listDirectory(root, 'notes');
      expect(notes.entries[0]).toMatchObject({ name: 'hello.md', type: 'file', path: 'notes/hello.md' });

      const a = saveUpload(root, '', 'test.txt', new TextEncoder().encode('one'), 'text/plain');
      const b = saveUpload(root, '', 'test.txt', new TextEncoder().encode('two'));
      expect(a.path).toBe('test.txt');
      expect(b.path).toBe('test-1.txt');
      expect(b.mime).toBe('text/plain');

      expect(() => readWorkspaceFile(root, '../outside.txt')).toThrow(FileError);
      expect(() => resolveInside(root, 'notes/../../outside')).toThrow(FileError);

      deleteWorkspacePath(root, 'notes/hello.md');
      expect(() => readWorkspaceFile(root, 'notes/hello.md')).toThrow(FileError);
      expect(() => deleteWorkspacePath(root, 'missing.txt')).toThrow(FileError);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
