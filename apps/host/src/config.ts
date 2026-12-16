import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { APP_NAME, DEFAULT_HOST_PORT } from '@openbot-mobile/contracts';

export interface HostPaths {
  dataDir: string;
  configFile: string;
  dbFile: string;
  workspacesRoot: string;
  logFile: string;
  pidFile: string;
  tmpDir: string;
}

export interface HostConfig {
  port: number;
  host: string;
  token: string;
  name: string;
  hostId: string;
  createdAt: string;
}

export function resolvePaths(overrides: { dataDir?: string; workspacesRoot?: string; logFile?: string } = {}): HostPaths {
  const home = process.env.HOME || homedir();
  const dataDir = resolve(overrides.dataDir || process.env.OPENBOT_MOBILE_DATA || join(home, '.local/share/openbot-mobile'));
  const workspacesRoot = resolve(
    overrides.workspacesRoot || process.env.OPENBOT_MOBILE_WORKSPACES || join(home, 'Openbot_mobile/agents'),
  );
  const logFile = resolve(overrides.logFile || process.env.OPENBOT_MOBILE_LOG || join(dataDir, 'host.log'));
  return {
    dataDir,
    configFile: join(dataDir, 'host.json'),
    dbFile: join(dataDir, 'host.db'),
    workspacesRoot,
    logFile,
    pidFile: join(dataDir, 'host.pid'),
    tmpDir: join(dataDir, 'tmp'),
  };
}

export function ensureDirs(paths: HostPaths): void {
  mkdirSync(paths.dataDir, { recursive: true, mode: 0o700 });
  mkdirSync(paths.tmpDir, { recursive: true, mode: 0o700 });
  mkdirSync(paths.workspacesRoot, { recursive: true, mode: 0o700 });
}

export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

export function createConfig(overrides: Partial<HostConfig> = {}): HostConfig {
  return {
    port: overrides.port ?? DEFAULT_HOST_PORT,
    host: overrides.host ?? '127.0.0.1',
    token: overrides.token ?? generateToken(),
    name: overrides.name ?? `${APP_NAME} Host`,
    hostId: overrides.hostId ?? `host_${randomBytes(6).toString('hex')}`,
    createdAt: overrides.createdAt ?? new Date().toISOString(),
  };
}

export function normalizeConfig(raw: unknown): HostConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const base = createConfig();
  const port = typeof obj.port === 'number' && Number.isInteger(obj.port) && obj.port > 0 && obj.port < 65536 ? obj.port : base.port;
  return {
    port,
    host: '127.0.0.1',
    token: typeof obj.token === 'string' && obj.token.length >= 16 ? obj.token : base.token,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : base.name,
    hostId: typeof obj.hostId === 'string' && obj.hostId ? obj.hostId : base.hostId,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : base.createdAt,
  };
}

export function loadOrCreateConfig(paths: HostPaths, overrides: Partial<HostConfig> = {}): HostConfig {
  ensureDirs(paths);
  if (existsSync(paths.configFile)) {
    try {
      const parsed = JSON.parse(readFileSync(paths.configFile, 'utf8'));
      const config = normalizeConfig({ ...parsed, ...overrides });
      // Make sure a partially invalid config file is repaired on disk.
      const merged = normalizeConfig(parsed);
      if (merged.token !== (parsed as HostConfig).token || merged.hostId !== (parsed as HostConfig).hostId) {
        saveConfig(paths, config);
      }
      return config;
    } catch {
      const backup = `${paths.configFile}.corrupt-${Date.now()}`;
      try {
        renameSync(paths.configFile, backup);
      } catch {
        /* ignore */
      }
    }
  }
  const config = createConfig(overrides);
  saveConfig(paths, config);
  return config;
}

export function saveConfig(paths: HostPaths, config: HostConfig): void {
  mkdirSync(paths.dataDir, { recursive: true, mode: 0o700 });
  const tmp = `${paths.configFile}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, paths.configFile);
  try {
    chmodSync(paths.configFile, 0o600);
  } catch {
    /* ignore */
  }
}
