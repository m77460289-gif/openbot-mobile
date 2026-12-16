#!/usr/bin/env bun
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import qrcode from 'qrcode-terminal';
import {
  APP_NAME,
  HOST_VERSION,
  buildPairingUri,
  parsePairingPayload,
} from '@openbot-mobile/contracts';
import {
  ensureDirs,
  generateToken,
  loadOrCreateConfig,
  resolvePaths,
  saveConfig,
  type HostConfig,
  type HostPaths,
} from './config';
import { Logger } from './logger';
import { createHost } from './server';

const HELP = `${APP_NAME} host v${HOST_VERSION}

Usage: openbot-host <command> [options]

Commands:
  start              Start the host in the background
  serve              Run the host in the foreground
  stop               Stop the background host
  restart            Restart the background host
  status             Show host status and provider availability
  logs [-n N] [-f]   Show host logs (default: last 50 lines)
  pair [--no-qr]     Print the pairing URI and QR code for the mobile app
  token [rotate]     Show the API token, or rotate it (host must be stopped)
  doctor             Diagnose the environment and configuration
  uninstall          Stop the host and remove the wrapper (data is kept)

Environment:
  OPENBOT_MOBILE_DATA        Data directory (default: ~/.local/share/openbot-mobile)
  OPENBOT_MOBILE_WORKSPACES  Agents workspace root (default: ~/Openbot_mobile/agents)
  OPENBOT_MOBILE_PORT        Listen port (default: 4780)
  OPENBOT_OPENCODE_CMD       OpenCode executable (default: opencode)
  OPENBOT_LOG_LEVEL          debug | info | warn | error
`;

/* -------------------------------------------------------------------------- */
/*  Small CLI helpers                                                          */
/* -------------------------------------------------------------------------- */

function parseArgs(argv: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  const takesValue = new Set(['n', 'port', 'data-dir', 'workspaces', 'url', 'token']);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq >= 0) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (takesValue.has(key) && next !== undefined && !next.startsWith('-')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === '-n' && argv[i + 1] !== undefined) {
      flags.n = argv[i + 1]!;
      i += 1;
    } else if (arg === '-f') {
      flags.follow = true;
    } else if (arg === '-h') {
      flags.help = true;
    } else if (arg.startsWith('-')) {
      flags[arg.slice(1)] = true;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function out(line = ''): void {
  try {
    process.stdout.write(`${line}\n`);
  } catch {
    /* stdout closed (e.g. piped to head) */
  }
}

function err(line: string): void {
  process.stderr.write(`${line}\n`);
}

function resolveCliPaths(flags: Record<string, string | boolean>): HostPaths {
  const overrides: { dataDir?: string; workspacesRoot?: string } = {};
  if (typeof flags['data-dir'] === 'string') overrides.dataDir = flags['data-dir']!;
  if (typeof flags.workspaces === 'string') overrides.workspacesRoot = flags.workspaces!;
  return resolvePaths(overrides);
}

function envPort(): number | null {
  const raw = process.env.OPENBOT_MOBILE_PORT;
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : null;
}

function applyEnvOverrides(flags: Record<string, string | boolean>): void {
  if (typeof flags['data-dir'] === 'string' && !process.env.OPENBOT_MOBILE_DATA) {
    process.env.OPENBOT_MOBILE_DATA = flags['data-dir']!;
  }
  if (typeof flags.workspaces === 'string' && !process.env.OPENBOT_MOBILE_WORKSPACES) {
    process.env.OPENBOT_MOBILE_WORKSPACES = flags.workspaces!;
  }
  if (typeof flags.port === 'string' && !process.env.OPENBOT_MOBILE_PORT) {
    process.env.OPENBOT_MOBILE_PORT = flags.port!;
  }
  if (typeof flags.token === 'string' && !process.env.OPENBOT_TOKEN) {
    process.env.OPENBOT_TOKEN = flags.token!;
  }
}

function readPid(paths: HostPaths): number | null {
  try {
    const raw = readFileSync(paths.pidFile, 'utf8').trim();
    const pid = Number(raw);
    if (!Number.isInteger(pid) || pid <= 0) return null;
    return pid;
  } catch {
    return null;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: any) {
    // EPERM means the process exists but belongs to someone else.
    return e?.code === 'EPERM';
  }
}

function removePidFile(paths: HostPaths, onlyIfPid?: number): void {
  try {
    if (onlyIfPid !== undefined) {
      const current = readPid(paths);
      if (current !== null && current !== onlyIfPid) return;
    }
    unlinkSync(paths.pidFile);
  } catch {
    /* ignore */
  }
}

function rotateLogIfLarge(logFile: string, maxBytes = 2 * 1024 * 1024): void {
  try {
    const st = statSync(logFile);
    if (st.size > maxBytes) {
      const backup = `${logFile}.1`;
      try {
        rmSync(backup, { force: true });
      } catch {
        /* ignore */
      }
      renameSync(logFile, backup);
    }
  } catch {
    /* ignore */
  }
}

async function fetchHealth(url: string, timeoutMs = 1200): Promise<any | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${url}/v1/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function printQr(text: string): void {
  qrcode.generate(text, { small: true }, (qr: string) => out(qr));
}

function maskToken(token: string): string {
  if (token.length <= 10) return '***';
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

function entryScript(): string {
  // Works both from `bun run src/cli.ts` and from a bundled `bun host.js`.
  const meta = (import.meta as any).path || (import.meta as any).dir;
  if (typeof meta === 'string' && /\.(ts|js|mjs|cjs)$/.test(meta)) return resolve(meta);
  const argv1 = process.argv[1];
  if (argv1) return resolve(argv1);
  throw new Error('Cannot determine CLI entry script path');
}

/* -------------------------------------------------------------------------- */
/*  Commands                                                                   */
/* -------------------------------------------------------------------------- */

async function cmdServe(flags: Record<string, string | boolean>): Promise<number> {
  applyEnvOverrides(flags);
  const paths = resolvePaths();
  ensureDirs(paths);
  const overrides: Partial<HostConfig> = {};
  if (typeof flags.port === 'string') {
    const port = Number(flags.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      err('Invalid --port value');
      return 1;
    }
    overrides.port = port;
  }
  if (typeof flags.token === 'string') overrides.token = flags.token;
  if (process.env.OPENBOT_MOBILE_PORT) {
    const port = Number(process.env.OPENBOT_MOBILE_PORT);
    if (Number.isInteger(port) && port > 0 && port < 65536) overrides.port = port;
  }
  if (process.env.OPENBOT_TOKEN) overrides.token = process.env.OPENBOT_TOKEN;

  const config = loadOrCreateConfig(paths, overrides);
  const logger = new Logger();
  logger.addSecret(config.token);

  let host: ReturnType<typeof createHost>;
  try {
    // Pass the resolved config through so CLI flags / env overrides (port, token) are honored.
    host = createHost({ logger, port: config.port, config: { token: config.token } });
  } catch (e: any) {
    logger.error('failed to start host', e);
    return 1;
  }

  mkdirSync(dirname(paths.pidFile), { recursive: true });
  writeFileSync(paths.pidFile, `${process.pid}\n`, { mode: 0o600 });
  logger.info(`${APP_NAME} host v${HOST_VERSION} listening on ${host.url}`, { pid: process.pid });

  if (flags.daemon && !process.env.OPENBOT_NO_WAKELOCK) {
    const wakeLock = Bun.which('termux-wake-lock');
    if (wakeLock) {
      try {
        Bun.spawn([wakeLock], { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' });
      } catch {
        /* optional */
      }
    }
  }

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info(`received ${signal}, shutting down`);
    try {
      await host.stop();
    } catch {
      /* ignore */
    }
    removePidFile(paths, process.pid);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGHUP', () => {
    // Ignore SIGHUP in daemon mode so a closed terminal doesn't kill the host.
  });
  process.on('uncaughtException', (e) => {
    logger.error('uncaught exception', e);
  });
  process.on('unhandledRejection', (e) => {
    logger.error('unhandled rejection', e);
  });

  // Keep the process alive.
  await new Promise<void>(() => {});
  return 0;
}

async function cmdStart(flags: Record<string, string | boolean>): Promise<number> {
  applyEnvOverrides(flags);
  const paths = resolvePaths();
  ensureDirs(paths);
  const config = loadOrCreateConfig(paths);
  const port = typeof flags.port === 'string' ? Number(flags.port) : (envPort() ?? config.port);
  const url = `http://${config.host}:${Number.isFinite(port) ? port : config.port}`;

  const existingPid = readPid(paths);
  if (existingPid && isAlive(existingPid)) {
    const health = await fetchHealth(url);
    if (health) {
      out(`Host is already running (pid ${existingPid}) at ${url}`);
      return 0;
    }
    // Process exists but health fails: give it a moment, then report.
    out(`Host process ${existingPid} exists but is not responding at ${url}.`);
    out('Run "openbot-host restart" to restart it.');
    return 1;
  }
  if (existingPid) removePidFile(paths);

  rotateLogIfLarge(paths.logFile);
  const logFd = openSync(paths.logFile, 'a', 0o600);
  try {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (typeof v === 'string') env[k] = v;
    }
    if (typeof flags['data-dir'] === 'string') env.OPENBOT_MOBILE_DATA = paths.dataDir;
    if (typeof flags.workspaces === 'string') env.OPENBOT_MOBILE_WORKSPACES = paths.workspacesRoot;
    if (typeof flags.port === 'string' && Number.isFinite(port)) {
      env.OPENBOT_MOBILE_PORT = String(port);
      // Persist the chosen port so subsequent commands agree on it.
      saveConfig(paths, { ...config, port });
    }
    const args = [process.execPath, entryScript(), 'serve', '--daemon'];
    if (typeof flags['data-dir'] === 'string') args.push('--data-dir', paths.dataDir);
    if (typeof flags.workspaces === 'string') args.push('--workspaces', paths.workspacesRoot);
    const proc = Bun.spawn(args, {
      cwd: dirname(paths.dataDir),
      env,
      stdin: 'ignore',
      stdout: logFd,
      stderr: logFd,
    });
    proc.unref();
  } finally {
    closeSync(logFd);
  }

  // Wait for the host to become healthy.
  const deadline = Date.now() + 8000;
  let health: any = null;
  let pid: number | null = null;
  while (Date.now() < deadline) {
    await Bun.sleep(150);
    pid = readPid(paths);
    if (pid && !isAlive(pid)) {
      err('Host process exited during startup. Recent log:');
      err(tailLines(paths.logFile, 20));
      return 1;
    }
    health = await fetchHealth(url, 500);
    if (health) break;
  }
  if (!health) {
    err(`Host did not become healthy at ${url} within 8 seconds. Recent log:`);
    err(tailLines(paths.logFile, 20));
    return 1;
  }
  const actualPid = readPid(paths);
  out(`${APP_NAME} host started (pid ${actualPid ?? '?'}) at ${url}`);
  out(`Data:       ${paths.dataDir}`);
  out(`Workspaces: ${paths.workspacesRoot}`);
  out(`Logs:       ${paths.logFile}`);
  out('');
  out('Pair your phone:');
  const payload = { url, token: config.token, name: config.name };
  out(buildPairingUri(payload));
  if (!flags['no-qr']) {
    out('');
    printQr(buildPairingUri(payload));
  }
  out('');
  out('Or run "openbot-host pair" any time to show the QR code again.');
  return 0;
}

function tailLines(file: string, count: number): string {
  try {
    const text = readFileSync(file, 'utf8');
    const lines = text.split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    return lines.slice(-Math.max(1, count)).join('\n');
  } catch {
    return '(no log file)';
  }
}

async function cmdStop(flags: Record<string, string | boolean>): Promise<number> {
  applyEnvOverrides(flags);
  const paths = resolvePaths();
  const pid = readPid(paths);
  if (!pid) {
    out('Host is not running (no pid file).');
    return 0;
  }
  if (!isAlive(pid)) {
    removePidFile(paths);
    out(`Host is not running (stale pid ${pid} removed).`);
    return 0;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch (e: any) {
    err(`Failed to signal pid ${pid}: ${e?.message ?? e}`);
    return 1;
  }
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    await Bun.sleep(100);
    if (!isAlive(pid)) break;
  }
  if (isAlive(pid)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* ignore */
    }
    await Bun.sleep(150);
  }
  removePidFile(paths, pid);
  out(`Host stopped (pid ${pid}).`);
  return 0;
}

async function cmdRestart(flags: Record<string, string | boolean>): Promise<number> {
  applyEnvOverrides(flags);
  await cmdStop(flags);
  return cmdStart(flags);
}

async function cmdStatus(flags: Record<string, string | boolean>): Promise<number> {
  applyEnvOverrides(flags);
  const paths = resolvePaths();
  const config = loadOrCreateConfig(paths);
  const pid = readPid(paths);
  const alive = pid !== null && isAlive(pid);
  const effectivePort = envPort() ?? config.port;
  const url = `http://${config.host}:${effectivePort}`;
  const health = await fetchHealth(url);
  const running = alive && !!health;
  out(`${APP_NAME} host v${HOST_VERSION}`);
  out(`Status:     ${running ? 'running' : alive ? 'process alive but not responding' : 'stopped'}`);
  out(`PID:        ${pid && alive ? pid : '-'}`);
  out(`URL:        ${config.host}:${effectivePort}`);
  out(`Data:       ${paths.dataDir}`);
  out(`Workspaces: ${paths.workspacesRoot}`);
  out(`Logs:       ${paths.logFile}`);
  out(`Token:      ${maskToken(config.token)} (use "openbot-host token" to reveal)`);
  if (running) {
    try {
      const res = await fetch(`${url}/v1/info`, { headers: { authorization: `Bearer ${config.token}` } });
      if (res.ok) {
        const info: any = await res.json();
        out(`Provider:   ${info.provider?.name ?? 'opencode'} ${info.provider?.version ?? ''} ${info.provider?.available ? '(available)' : `(unavailable: ${info.provider?.error ?? 'unknown'})`}`);
        const agentsRes = await fetch(`${url}/v1/agents?includeArchived=1`, {
          headers: { authorization: `Bearer ${config.token}` },
        });
        if (agentsRes.ok) {
          const data: any = await agentsRes.json();
          out(`Agents:     ${Array.isArray(data.agents) ? data.agents.length : 0}`);
        }
      }
    } catch {
      /* non-fatal */
    }
  }
  return running ? 0 : 3;
}

async function cmdLogs(flags: Record<string, string | boolean>): Promise<number> {
  applyEnvOverrides(flags);
  const paths = resolvePaths();
  if (!existsSync(paths.logFile)) {
    out('No log file yet.');
    return 0;
  }
  const count = Math.max(1, Math.min(2000, Number(flags.n ?? 50) || 50));
  const tail = tailLines(paths.logFile, count);
  if (tail) out(tail);
  if (flags.follow) {
    const proc = Bun.spawn(['tail', '-n', '0', '-f', paths.logFile], { stdout: 'inherit', stderr: 'inherit', stdin: 'ignore' });
    const code = await proc.exited;
    return code;
  }
  return 0;
}

function cmdPair(flags: Record<string, string | boolean>): number {
  applyEnvOverrides(flags);
  const paths = resolvePaths();
  const config = loadOrCreateConfig(paths);
  let url = `http://${config.host}:${envPort() ?? config.port}`;
  let token = config.token;
  let name = config.name;
  if (typeof flags.url === 'string') url = flags.url.replace(/\/+$/, '');
  if (typeof flags.token === 'string') token = flags.token;
  const uri = buildPairingUri({ url, token, name });
  const parsed = parsePairingPayload(uri);
  if (!parsed) {
    err('Failed to build pairing payload');
    return 1;
  }
  out(`Pairing URI:\n${uri}\n`);
  if (!flags['no-qr']) {
    printQr(uri);
    out('');
  }
  out('Scan this QR code in the Openbot Mobile app, or paste the URI manually.');
  return 0;
}

function cmdToken(positional: string[], flags: Record<string, string | boolean>): number {
  applyEnvOverrides(flags);
  const paths = resolvePaths();
  const config = loadOrCreateConfig(paths);
  const sub = positional[0] ?? 'show';
  if (sub === 'show') {
    out(config.token);
    return 0;
  }
  if (sub === 'rotate') {
    const pid = readPid(paths);
    if (pid && isAlive(pid)) {
      err('Host is running. Stop it first with "openbot-host stop", rotate the token, then start it again.');
      return 1;
    }
    const next = generateToken();
    saveConfig(paths, { ...config, token: next });
    try {
      chmodSync(paths.configFile, 0o600);
    } catch {
      /* ignore */
    }
    out('Token rotated. All paired devices must pair again.');
    out(next);
    return 0;
  }
  err(`Unknown token subcommand: ${sub}. Use "token" or "token rotate".`);
  return 1;
}

async function cmdDoctor(flags: Record<string, string | boolean>): Promise<number> {
  applyEnvOverrides(flags);
  const paths = resolvePaths();
  let failures = 0;
  const check = (ok: boolean, label: string, detail = '') => {
    if (!ok) failures += 1;
    out(`${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  };

  out(`${APP_NAME} doctor\n`);
  check(true, 'Bun', Bun.version);
  check(process.platform !== 'win32' || true, 'Platform', `${process.platform} ${process.arch}`);

  // Data directory writability
  try {
    ensureDirs(paths);
    const probe = resolve(paths.dataDir, `.doctor-${process.pid}`);
    writeFileSync(probe, 'ok');
    rmSync(probe, { force: true });
    check(true, 'Data directory writable', paths.dataDir);
  } catch (e: any) {
    check(false, 'Data directory writable', `${paths.dataDir} (${e?.message ?? e})`);
  }

  try {
    const config = loadOrCreateConfig(paths);
    check(true, 'Config loaded', `${paths.configFile} (${maskToken(config.token)})`);
    check(config.token.length >= 32, 'Token strength', `${config.token.length} chars`);
  } catch (e: any) {
    check(false, 'Config loaded', e?.message ?? String(e));
  }

  // Database
  try {
    const { openDatabase, schemaVersion } = await import('./db');
    const db = openDatabase(paths.dbFile);
    const integrity = db.query('PRAGMA integrity_check').get() as { integrity_check?: string } | null;
    check(integrity?.integrity_check === 'ok', 'Database integrity', `${paths.dbFile} (schema v${schemaVersion(db)})`);
    db.close();
  } catch (e: any) {
    check(false, 'Database integrity', e?.message ?? String(e));
  }

  // OpenCode CLI
  const providerCmd = process.env.OPENBOT_OPENCODE_CMD || 'opencode';
  const resolved = Bun.which(providerCmd);
  if (!resolved) {
    check(false, 'OpenCode CLI', `"${providerCmd}" not found in PATH. Install it (e.g. npm/bun global install of opencode).`);
  } else {
    try {
      const proc = Bun.spawn([resolved, '--version'], { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
      const text = (await new Response(proc.stdout as ReadableStream).text()) + (await new Response(proc.stderr as ReadableStream).text());
      const code = await proc.exited;
      const version = text.replace(/\x1b\[[0-9;]*m/g, '').trim();
      check(code === 0, 'OpenCode CLI', `${resolved} (${version || 'version unknown'})`);
    } catch (e: any) {
      check(false, 'OpenCode CLI', e?.message ?? String(e));
    }
  }

  // Port availability (if host is running, that's fine)
  try {
    const config = loadOrCreateConfig(paths);
    const url = `http://${config.host}:${config.port}`;
    const health = await fetchHealth(url, 800);
    if (health) {
      check(true, 'Host port', `${config.port} in use by this host (healthy)`);
    } else {
      let inUse = false;
      try {
        const listener = Bun.listen({ hostname: config.host, port: config.port, socket: { data() {} } });
        listener.stop(true);
      } catch {
        inUse = true;
      }
      check(!inUse, 'Host port available', `${config.host}:${config.port}`);
    }
  } catch (e: any) {
    check(false, 'Host port', e?.message ?? String(e));
  }

  // Termux helpers (optional)
  if (Bun.which('termux-wake-lock')) {
    check(true, 'termux-wake-lock', 'available (host uses it when started in background)');
  } else {
    out('• termux-wake-lock not found (optional; recommended on Termux)');
  }

  out('');
  out(failures === 0 ? 'All checks passed.' : `${failures} check(s) failed.`);
  return failures === 0 ? 0 : 1;
}

async function cmdUninstall(flags: Record<string, string | boolean>): Promise<number> {
  applyEnvOverrides(flags);
  const paths = resolvePaths();
  await cmdStop(flags);
  const prefix = process.env.PREFIX || '/data/data/com.termux/files/usr';
  const wrapper = resolve(prefix, 'bin/openbot-host');
  try {
    const content = readFileSync(wrapper, 'utf8');
    if (content.includes('Openbot Mobile host wrapper')) {
      rmSync(wrapper, { force: true });
      out(`Removed wrapper ${wrapper}`);
    } else {
      out(`Left ${wrapper} in place (not an Openbot Mobile wrapper).`);
    }
  } catch {
    out('No wrapper installed.');
  }
  if (flags.purge) {
    try {
      rmSync(paths.dataDir, { recursive: true, force: true });
      out(`Removed data directory ${paths.dataDir}`);
    } catch (e: any) {
      err(`Failed to remove data directory: ${e?.message ?? e}`);
    }
  } else {
    out(`Data kept at ${paths.dataDir} (use --purge to delete it).`);
  }
  if (flags['purge-workspaces']) {
    try {
      rmSync(paths.workspacesRoot, { recursive: true, force: true });
      out(`Removed workspaces root ${paths.workspacesRoot}`);
    } catch (e: any) {
      err(`Failed to remove workspaces: ${e?.message ?? e}`);
    }
  }
  return 0;
}

/* -------------------------------------------------------------------------- */
/*  Main                                                                       */
/* -------------------------------------------------------------------------- */

async function main(): Promise<number> {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  if (flags.version || flags.v) {
    out(HOST_VERSION);
    return 0;
  }
  if (flags.help || flags.h || positional.length === 0) {
    out(HELP);
    return 0;
  }
  const command = positional[0]!;
  try {
    switch (command) {
      case 'serve':
        return await cmdServe(flags);
      case 'start':
        return await cmdStart(flags);
      case 'stop':
        return await cmdStop(flags);
      case 'restart':
        return await cmdRestart(flags);
      case 'status':
        return await cmdStatus(flags);
      case 'logs':
        return await cmdLogs(flags);
      case 'pair':
        return cmdPair(flags);
      case 'token':
        return cmdToken(positional.slice(1), flags);
      case 'doctor':
        return await cmdDoctor(flags);
      case 'uninstall':
        return await cmdUninstall(flags);
      case 'version':
        out(HOST_VERSION);
        return 0;
      default:
        err(`Unknown command: ${command}\n`);
        out(HELP);
        return 1;
    }
  } catch (e: any) {
    err(`Error: ${e?.message ?? String(e)}`);
    if (process.env.OPENBOT_DEBUG) err(e?.stack ?? '');
    return 1;
  }
}

const code = await main();
if (code !== 0) process.exit(code);
