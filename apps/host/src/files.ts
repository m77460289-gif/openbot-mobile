import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { MAX_TEXT_FILE_BYTES, type FileEntry, type FileRef } from '@openbot-mobile/contracts';

export class FileError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = 'FileError';
  }
}

export const MAX_FILE_READ_BYTES = 25 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  '.txt': 'text/plain',
  '.log': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.json': 'application/json',
  '.jsonc': 'application/json',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.cjs': 'text/javascript',
  '.ts': 'text/typescript',
  '.tsx': 'text/typescript',
  '.jsx': 'text/javascript',
  '.py': 'text/x-python',
  '.sh': 'text/x-shellscript',
  '.bash': 'text/x-shellscript',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.css': 'text/css',
  '.scss': 'text/x-scss',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.csv': 'text/csv',
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
  '.toml': 'application/toml',
  '.ini': 'text/plain',
  '.env': 'text/plain',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.tar': 'application/x-tar',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.wasm': 'application/wasm',
};

export function guessMime(fileName: string): string {
  const ext = extname(fileName).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

export function isImageMime(mime: string): boolean {
  return /^image\/(png|jpe?g|webp|gif|bmp)$/i.test(mime);
}

export function normalizeRelPath(relPath: string, options: { allowRoot?: boolean } = {}): string {
  if (typeof relPath !== 'string') throw new FileError('invalid_path', 'Invalid path');
  if (relPath.includes('\0')) throw new FileError('invalid_path', 'Invalid path');
  const unified = relPath.replace(/\\/g, '/').trim();
  if (unified === '' || unified === '.') {
    if (options.allowRoot) return '';
    throw new FileError('invalid_path', 'Path is required');
  }
  if (isAbsolute(unified) || unified.startsWith('/') || /^[a-zA-Z]:/.test(unified)) {
    throw new FileError('invalid_path', 'Absolute paths are not allowed');
  }
  const segments = unified.split('/').filter((s) => s !== '' && s !== '.');
  if (segments.some((s) => s === '..')) {
    throw new FileError('invalid_path', 'Path traversal is not allowed');
  }
  if (segments.length === 0) {
    if (options.allowRoot) return '';
    throw new FileError('invalid_path', 'Path is required');
  }
  return segments.join('/');
}

/**
 * Resolves a workspace-relative path to an absolute path inside root.
 * Rejects absolute paths, traversal, null bytes and symlinks anywhere below root.
 */
export function resolveInside(root: string, relPath: string, options: { allowRoot?: boolean } = {}): { rel: string; abs: string } {
  const cleanRoot = resolve(root);
  const rel = normalizeRelPath(relPath, options);
  const abs = rel ? resolve(cleanRoot, rel) : cleanRoot;
  const relToRoot = relative(cleanRoot, abs);
  if (relToRoot.startsWith('..') || isAbsolute(relToRoot)) {
    throw new FileError('invalid_path', 'Path escapes the workspace');
  }
  // Walk every existing component below root and refuse symlinks.
  if (rel) {
    let cursor = cleanRoot;
    for (const segment of rel.split('/')) {
      cursor = join(cursor, segment);
      let st;
      try {
        st = lstatSync(cursor);
      } catch (err: any) {
        if (err?.code === 'ENOENT') break;
        throw new FileError('invalid_path', 'Cannot inspect path');
      }
      if (st.isSymbolicLink()) {
        throw new FileError('invalid_path', 'Symbolic links are not allowed');
      }
    }
  }
  return { rel, abs };
}

export function listDirectory(root: string, relPath = ''): { path: string; entries: FileEntry[] } {
  const { rel, abs } = resolveInside(root, relPath, { allowRoot: true });
  let st;
  try {
    st = lstatSync(abs);
  } catch {
    throw new FileError('not_found', 'Directory not found', 404);
  }
  if (!st.isDirectory()) throw new FileError('not_directory', 'Not a directory');
  const entries: FileEntry[] = [];
  for (const dirent of readdirSync(abs, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${dirent.name}` : dirent.name;
    let cst;
    try {
      cst = lstatSync(join(abs, dirent.name));
    } catch {
      continue;
    }
    if (cst.isSymbolicLink()) continue;
    if (cst.isDirectory()) {
      entries.push({ name: dirent.name, path: childRel, type: 'dir', size: 0, mtime: Math.round(cst.mtimeMs) });
    } else if (cst.isFile()) {
      entries.push({ name: dirent.name, path: childRel, type: 'file', size: cst.size, mtime: Math.round(cst.mtimeMs) });
    }
  }
  entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
  return { path: rel, entries };
}

export function readWorkspaceFile(
  root: string,
  relPath: string,
  maxBytes = MAX_FILE_READ_BYTES,
): { bytes: Uint8Array; mime: string; name: string; rel: string; size: number; mtime: number } {
  const { rel, abs } = resolveInside(root, relPath);
  let st;
  try {
    st = lstatSync(abs);
  } catch {
    throw new FileError('not_found', 'File not found', 404);
  }
  if (!st.isFile()) throw new FileError('not_file', 'Not a file');
  if (st.size > maxBytes) throw new FileError('too_large', 'File is too large to read', 413);
  const bytes = new Uint8Array(readFileSync(abs));
  return {
    bytes,
    mime: guessMime(rel),
    name: basename(rel),
    rel,
    size: st.size,
    mtime: Math.round(st.mtimeMs),
  };
}

export function writeWorkspaceTextFile(
  root: string,
  relPath: string,
  content: string,
): { file: { path: string; name: string; size: number; mtime: number } } {
  if (typeof content !== 'string') throw new FileError('invalid_body', 'Content must be a string');
  const byteLength = Buffer.byteLength(content, 'utf8');
  if (byteLength > MAX_TEXT_FILE_BYTES) {
    throw new FileError('too_large', 'File content is too large', 413);
  }
  const { rel, abs } = resolveInside(root, relPath);
  if (existsSync(abs)) {
    const st = lstatSync(abs);
    if (st.isDirectory()) throw new FileError('is_directory', 'Path is a directory');
  }
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content, { encoding: 'utf8' });
  const st = lstatSync(abs);
  return { file: { path: rel, name: basename(rel), size: st.size, mtime: Math.round(st.mtimeMs) } };
}

export function sanitizeFileName(input: string): string {
  let name = (input || '').replace(/\\/g, '/');
  name = name.split('/').pop() ?? '';
  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  name = name.replace(/^\.+$/, '');
  if (!name) name = 'file';
  if (name.length > 100) {
    const ext = extname(name).slice(0, 16);
    const stem = basename(name, ext).slice(0, Math.max(1, 100 - ext.length));
    name = `${stem}${ext}`;
  }
  return name;
}

function uniqueName(dirAbs: string, desired: string): string {
  if (!existsSync(join(dirAbs, desired))) return desired;
  const ext = extname(desired);
  const stem = basename(desired, ext);
  for (let i = 1; i < 1000; i += 1) {
    const candidate = `${stem}-${i}${ext}`;
    if (!existsSync(join(dirAbs, candidate))) return candidate;
  }
  return `${stem}-${Date.now()}${ext}`;
}

export function saveUpload(
  root: string,
  dirRelPath: string,
  fileName: string,
  data: Uint8Array,
  mime?: string,
): FileRef {
  const { rel: dirRel, abs: dirAbs } = resolveInside(root, dirRelPath || '', { allowRoot: true });
  // Reject an existing non-directory at the target directory.
  if (existsSync(dirAbs)) {
    const st = lstatSync(dirAbs);
    if (!st.isDirectory()) throw new FileError('not_directory', 'Upload target is not a directory');
  }
  mkdirSync(dirAbs, { recursive: true });
  const safeName = sanitizeFileName(fileName);
  const finalName = uniqueName(dirAbs, safeName);
  const abs = join(dirAbs, finalName);
  // 'wx' fails instead of overwriting; we already picked a unique name.
  writeFileSync(abs, data, { flag: 'wx' });
  const st = lstatSync(abs);
  const rel = dirRel ? `${dirRel}/${finalName}` : finalName;
  return {
    path: rel,
    name: finalName,
    mime: mime && mime.trim() ? mime.split(';')[0]!.trim() : guessMime(finalName),
    size: st.size,
  };
}

export function deleteWorkspacePath(root: string, relPath: string): void {
  const { rel, abs } = resolveInside(root, relPath);
  let st;
  try {
    st = lstatSync(abs);
  } catch {
    throw new FileError('not_found', 'Path not found', 404);
  }
  if (st.isSymbolicLink()) throw new FileError('invalid_path', 'Symbolic links are not allowed');
  if (st.isDirectory()) {
    rmSync(abs, { recursive: true, force: true });
  } else {
    unlinkSync(abs);
  }
  void rel;
}

export function ensureWorkspaceDir(workspace: string): void {
  mkdirSync(workspace, { recursive: true, mode: 0o700 });
}

export function fileExistsInside(root: string, relPath: string): boolean {
  try {
    const { abs } = resolveInside(root, relPath);
    const st = lstatSync(abs);
    return st.isFile();
  } catch {
    return false;
  }
}

export function statInside(root: string, relPath: string): { size: number; mtime: number } {
  const { abs } = resolveInside(root, relPath);
  const st = lstatSync(abs);
  return { size: st.size, mtime: Math.round(st.mtimeMs) };
}
