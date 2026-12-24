import { afterAll, describe, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  ALLOW_EXTERNAL_APPS_COMMANDS,
  HOST_STARTED_MARKER,
  buildHostStartScript,
  describeHostStartError,
  hasHostStartedMarker,
  isLocalHostUrl,
  parseHostStartErrorCode,
} from '../src/lib/hostControl';
import { translate } from '../src/lib/i18n';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'openbot-host-start-'));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function runStartScript(options: {
  hostJs?: string | null;
  bunAvailable?: boolean;
}) {
  const bash = Bun.which('bash');
  if (!bash) throw new Error('bash not available');
  const home = makeTempDir();
  const prefix = join(home, 'usr');
  mkdirSync(join(prefix, 'bin'), { recursive: true });
  if (options.hostJs !== null) {
    const bundleDir = join(home, '.local', 'share', 'openbot-mobile', 'app');
    mkdirSync(bundleDir, { recursive: true });
    writeFileSync(join(bundleDir, 'host.js'), options.hostJs ?? '');
  }
  const bunBin = Bun.which('bun');
  const path = options.bunAvailable === false || !bunBin ? join(home, 'empty-bin') : dirname(bunBin);
  mkdirSync(path, { recursive: true });
  const scriptFile = join(home, 'start.sh');
  writeFileSync(scriptFile, buildHostStartScript());
  chmodSync(scriptFile, 0o700);
  const result = Bun.spawnSync([bash, scriptFile], {
    env: {
      HOME: home,
      PREFIX: prefix,
      PATH: path,
      TMPDIR: home,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return {
    home,
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
}

describe('isLocalHostUrl', () => {
  test('accepts loopback hosts only', () => {
    expect(isLocalHostUrl('http://127.0.0.1:4780')).toBe(true);
    expect(isLocalHostUrl('http://localhost:4780')).toBe(true);
    expect(isLocalHostUrl('http://[::1]:4780')).toBe(true);
    expect(isLocalHostUrl('https://127.0.0.1')).toBe(true);
    expect(isLocalHostUrl('http://127.0.0.2:4780')).toBe(false);
    expect(isLocalHostUrl('http://localhost.evil.example:4780')).toBe(false);
    expect(isLocalHostUrl('http://192.168.1.20:4780')).toBe(false);
    expect(isLocalHostUrl('https://host.example.com')).toBe(false);
    expect(isLocalHostUrl('http://user@127.0.0.1:4780')).toBe(false);
    expect(isLocalHostUrl('127.0.0.1:4780')).toBe(true);
    expect(isLocalHostUrl('localhost:4780')).toBe(true);
    expect(isLocalHostUrl('not a url')).toBe(false);
    expect(isLocalHostUrl('')).toBe(false);
  });
});

describe('buildHostStartScript', () => {
  test('is valid bash and only starts the installed bundle (no downloads or token output)', () => {
    const script = buildHostStartScript();
    const bash = Bun.which('bash');
    if (bash) {
      const syntax = Bun.spawnSync([bash, '-n'], { stdin: Buffer.from(script) });
      expect(syntax.exitCode).toBe(0);
    }
    expect(script).toContain('.local/share/openbot-mobile/app/host.js');
    expect(script).toContain('start --no-qr');
    expect(script).toContain('restart --no-qr');
    expect(script).toContain('OPENBOT_HOST_STARTED=1');
    expect(script).toContain('OPENBOT_START_ERROR=host_not_installed');
    expect(script).not.toContain('curl');
    expect(script).not.toContain('releases');
    expect(script).not.toContain('install-host');
    expect(script).not.toContain('pair --no-qr');
  });

  test('reports host_not_installed when the bundle is missing', () => {
    const run = runStartScript({ hostJs: null });
    expect(run.exitCode).not.toBe(0);
    expect(run.stdout).not.toContain(HOST_STARTED_MARKER);
    expect(parseHostStartErrorCode(run.stderr)).toBe('host_not_installed');
  });

  test('reports bun_missing when bun is not on PATH', () => {
    const run = runStartScript({ hostJs: '// noop', bunAvailable: false });
    expect(run.exitCode).not.toBe(0);
    expect(parseHostStartErrorCode(run.stderr)).toBe('bun_missing');
  });

  test('starts the host and hides the pairing URI/token', () => {
    const fakeHost = `
      const fs = require('fs');
      fs.appendFileSync(process.env.HOME + '/calls.log', process.argv.slice(2).join(' ') + '\\n');
      if (process.argv[2] === 'start') {
        console.log('Pair your phone:');
        console.log('openbotmobile://pair?url=http%3A%2F%2F127.0.0.1%3A4780&token=SUPERSECRETTOKEN1234567890');
        process.exit(0);
      }
      process.exit(1);
    `;
    const run = runStartScript({ hostJs: fakeHost });
    expect(run.exitCode).toBe(0);
    expect(hasHostStartedMarker(run.stdout)).toBe(true);
    expect(run.stdout.trim()).toBe('OPENBOT_HOST_STARTED=1');
    expect(run.stdout).not.toContain('SUPERSECRET');
    expect(run.stderr).not.toContain('SUPERSECRET');
    expect(readFileSync(join(run.home, 'calls.log'), 'utf8')).toBe('start --no-qr\n');
  });

  test('falls back to restart when start fails', () => {
    const fakeHost = `
      const fs = require('fs');
      fs.appendFileSync(process.env.HOME + '/calls.log', process.argv.slice(2).join(' ') + '\\n');
      if (process.argv[2] === 'restart') {
        console.log('openbotmobile://pair?token=RESTARTSECRETTOKEN1234567890');
        process.exit(0);
      }
      console.error('Host process exists but is not responding');
      process.exit(1);
    `;
    const run = runStartScript({ hostJs: fakeHost });
    expect(run.exitCode).toBe(0);
    expect(hasHostStartedMarker(run.stdout)).toBe(true);
    expect(run.stdout).not.toContain('RESTARTSECRET');
    expect(run.stderr).not.toContain('RESTARTSECRET');
    expect(readFileSync(join(run.home, 'calls.log'), 'utf8')).toBe(
      'start --no-qr\nrestart --no-qr\n',
    );
  });

  test('reports start_failed with the CLI tail when both start and restart fail', () => {
    const fakeHost = `
      console.error('Host did not become healthy at http://127.0.0.1:4780');
      console.error('openbotmobile://pair?token=FAILSECRETTOKEN1234567890');
      process.exit(1);
    `;
    const run = runStartScript({ hostJs: fakeHost });
    expect(run.exitCode).not.toBe(0);
    expect(run.stdout).not.toContain(HOST_STARTED_MARKER);
    expect(parseHostStartErrorCode(run.stderr)).toBe('start_failed');
    expect(run.stderr).toContain('Host did not become healthy');
  });
});

describe('markers and error mapping', () => {
  test('parses markers from noisy output', () => {
    expect(parseHostStartErrorCode('noise\nOPENBOT_START_ERROR=start_failed\nmore')).toBe('start_failed');
    expect(parseHostStartErrorCode('no marker')).toBeNull();
    expect(parseHostStartErrorCode('OPENBOT_START_ERROR=')).toBeNull();
    expect(hasHostStartedMarker('something\nOPENBOT_HOST_STARTED=1\n')).toBe(true);
    expect(hasHostStartedMarker('OPENBOT_HOST_STARTED=1 extra')).toBe(false);
  });

  test('maps error codes to translated copy and follow-up actions', () => {
    expect(describeHostStartError('native-unavailable')).toEqual({
      messageKey: 'autoSetupNativeUnavailable',
    });
    expect(describeHostStartError('termux-missing')).toMatchObject({
      messageKey: 'autoSetupTermuxMissingBody',
      action: 'install-termux',
    });
    expect(describeHostStartError('ERR_TERMUX_NOT_INSTALLED')).toMatchObject({
      action: 'install-termux',
    });
    expect(describeHostStartError('ERR_TERMUX_PERMISSION')).toMatchObject({
      messageKey: 'autoSetupPermissionBody',
      action: 'app-settings',
    });
    expect(describeHostStartError('permission-missing')).toMatchObject({ action: 'app-settings' });
    expect(describeHostStartError('termux_external_apps')).toEqual({
      messageKey: 'autoSetupExternalAppsBody',
      showCommands: true,
      action: 'open-termux',
    });
    expect(describeHostStartError('ERR_TERMUX_TIMEOUT')).toEqual({ messageKey: 'hostStartTimeout' });
    expect(describeHostStartError('host_not_installed')).toEqual({
      messageKey: 'hostStartMissingDeps',
    });
    expect(describeHostStartError('bun_missing')).toEqual({ messageKey: 'hostStartMissingDeps' });
    expect(describeHostStartError('host_start_unreachable')).toEqual({
      messageKey: 'hostStartUnreachable',
    });
    expect(describeHostStartError('start_failed')).toEqual({
      messageKey: 'hostStartFailed',
      showDetail: true,
    });
    expect(describeHostStartError('something_else')).toEqual({
      messageKey: 'hostStartFailed',
      showDetail: true,
    });
    expect(ALLOW_EXTERNAL_APPS_COMMANDS).toContain('allow-external-apps=true');
    expect(ALLOW_EXTERNAL_APPS_COMMANDS).toContain('termux-reload-settings');
  });

  test('host start copy exists in Persian and English', () => {
    const keys = [
      'hostStartAction',
      'hostStarting',
      'hostStartingShort',
      'hostStartSuccess',
      'hostStartFailedTitle',
      'hostStartTimeout',
      'hostStartMissingDeps',
      'hostStartUnreachable',
      'hostStartFailed',
      'hostStartAutoLabel',
      'hostStartAutoDescription',
      'hostStartSettingsSubtitle',
    ];
    for (const key of keys) {
      const fa = translate('fa', key);
      const en = translate('en', key);
      expect(fa).not.toBe(key);
      expect(en).not.toBe(key);
      expect(fa).not.toBe(en);
    }
  });
});
