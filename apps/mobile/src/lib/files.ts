const MIME_BY_EXT: Record<string, string> = {
  txt: 'text/plain',
  log: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  json: 'application/json',
  jsonc: 'application/json',
  js: 'application/javascript',
  mjs: 'application/javascript',
  cjs: 'application/javascript',
  jsx: 'application/javascript',
  ts: 'text/typescript',
  tsx: 'text/typescript',
  py: 'text/x-python',
  rb: 'text/x-ruby',
  go: 'text/x-go',
  rs: 'text/x-rust',
  java: 'text/x-java',
  kt: 'text/x-kotlin',
  c: 'text/x-c',
  h: 'text/x-c',
  cpp: 'text/x-c++',
  hpp: 'text/x-c++',
  cs: 'text/x-csharp',
  php: 'application/x-httpd-php',
  sh: 'application/x-sh',
  bash: 'application/x-sh',
  zsh: 'application/x-sh',
  fish: 'application/x-sh',
  yml: 'application/yaml',
  yaml: 'application/yaml',
  toml: 'application/toml',
  xml: 'application/xml',
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  scss: 'text/css',
  less: 'text/css',
  sql: 'application/sql',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  ini: 'text/plain',
  conf: 'text/plain',
  env: 'text/plain',
  gitignore: 'text/plain',
  dockerignore: 'text/plain',
  lock: 'text/plain',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  heic: 'image/heic',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  zip: 'application/zip',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  wasm: 'application/wasm',
};

const CODE_EXTS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'json',
  'jsonc',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'c',
  'h',
  'cpp',
  'hpp',
  'cs',
  'php',
  'sh',
  'bash',
  'zsh',
  'fish',
  'yml',
  'yaml',
  'toml',
  'xml',
  'html',
  'htm',
  'css',
  'scss',
  'less',
  'sql',
  'ini',
  'conf',
  'env',
  'lock',
]);

export function extOf(path: string): string {
  const name = path.split('/').pop() ?? path;
  const lower = name.toLowerCase();
  if (lower.startsWith('.') && !lower.slice(1).includes('.')) return lower.slice(1);
  const idx = lower.lastIndexOf('.');
  if (idx < 0) return '';
  return lower.slice(idx + 1);
}

export function mimeFromPath(path: string): string {
  return MIME_BY_EXT[extOf(path)] ?? 'application/octet-stream';
}

export function isTextPath(path: string): boolean {
  const mime = mimeFromPath(path);
  return mime.startsWith('text/') || ['application/json', 'application/xml', 'application/javascript', 'application/x-sh', 'application/yaml', 'application/toml', 'application/sql', 'image/svg+xml'].includes(mime);
}

export function isImagePath(path: string): boolean {
  const mime = mimeFromPath(path);
  return mime.startsWith('image/') && mime !== 'image/svg+xml';
}

export function isCodePath(path: string): boolean {
  return CODE_EXTS.has(extOf(path));
}

export function baseName(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path;
}

export function parentPath(path: string): string {
  const parts = path.split('/').filter(Boolean);
  parts.pop();
  return parts.join('/');
}

export function joinPath(dir: string, name: string): string {
  const cleanDir = dir.replace(/^\/+|\/+$/g, '');
  const cleanName = name.replace(/^\/+/, '');
  return cleanDir ? `${cleanDir}/${cleanName}` : cleanName;
}
