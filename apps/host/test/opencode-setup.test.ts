import { afterAll, describe, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import {
  buildOpenCodeDetectScript,
  buildOpenCodeInstallScript,
  parseOpenCodeDetection,
  parseOpenCodeInstallOutput,
} from '../../../apps/mobile/src/lib/opencodeScripts';
import {
  hasOpenCodeHelpMarkers,
  inspectOpenCodeCli,
  openCodeCandidatePaths,
  parseOpenCodeVersionOutput,
  resolveOpenCodeCli,
} from '../src/acp/opencode';

const dirs: string[] = [];
function makeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'openbot-opencode-test-'));
  dirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe('OpenCode setup output parsers', () => {
  test('parses a successful detection with rejected lookalikes', () => {
    const stdout = [
      'OPENBOT_OPENCODE_FOUND=1',
      'OPENBOT_OPENCODE_CHECKED=3',
      'OPENBOT_OPENCODE_REJECTED=2',
      'OPENBOT_OPENCODE_PATH=/data/data/com.termux/files/usr/bin/opencode',
      'OPENBOT_OPENCODE_VERSION=2.6.6',
      'OPENBOT_OPENCODE_METHOD=termux-pkg',
      'OPENBOT_OPENCODE_PKG_STATUS=installed',
      'OPENBOT_OPENCODE_PKG_VERSION=2.6.6',
      'OPENBOT_OPENCODE_REJECTED_ITEM=/data/data/com.termux/files/usr/lib/opencode/opencode-pty-abc.|version-marker-missing',
      'OPENBOT_OPENCODE_REJECTED_ITEM=/home/.local/bin/opencode|help-marker-missing',
      'OPENBOT_OPENCODE_SCAN_DONE=1',
    ].join('\n');
    const detection = parseOpenCodeDetection(stdout);
    expect(detection).toEqual({
      found: true,
      path: '/data/data/com.termux/files/usr/bin/opencode',
      version: '2.6.6',
      method: 'termux-pkg',
      packageStatus: 'installed',
      packageVersion: '2.6.6',
      checked: 3,
      rejectedCount: 2,
      rejected: [
        { path: '/data/data/com.termux/files/usr/lib/opencode/opencode-pty-abc.', reason: 'version-marker-missing' },
        { path: '/home/.local/bin/opencode', reason: 'help-marker-missing' },
      ],
    });
  });

  test('parses a missing OpenCode and rejects incomplete output', () => {
    const missing = parseOpenCodeDetection(
      [
        'OPENBOT_OPENCODE_FOUND=0',
        'OPENBOT_OPENCODE_CHECKED=1',
        'OPENBOT_OPENCODE_REJECTED=1',
        'OPENBOT_OPENCODE_REJECTED_ITEM=/home/opencode-example|version-exit-127',
        'OPENBOT_OPENCODE_SCAN_DONE=1',
      ].join('\n'),
    );
    expect(missing?.found).toBe(false);
    expect(missing?.path).toBeNull();
    expect(missing?.version).toBeNull();
    expect(missing?.rejected).toEqual([{ path: '/home/opencode-example', reason: 'version-exit-127' }]);
    expect(parseOpenCodeDetection('OPENBOT_OPENCODE_FOUND=1\n')).toBeNull();
  });

  test('parses install success, already-present and failure logs', () => {
    const already = parseOpenCodeInstallOutput(
      [
        'OPENBOT_OPENCODE_FOUND=1',
        'OPENBOT_OPENCODE_CHECKED=2',
        'OPENBOT_OPENCODE_REJECTED=1',
        'OPENBOT_OPENCODE_PATH=/data/data/com.termux/files/usr/bin/opencode',
        'OPENBOT_OPENCODE_VERSION=2.6.6',
        'OPENBOT_OPENCODE_METHOD=termux-pkg',
        'OPENBOT_OPENCODE_SCAN_DONE=1',
        'OPENBOT_OPENCODE_ALREADY=1',
        'OPENBOT_OPENCODE_INSTALL_METHOD=termux-pkg',
        'OPENBOT_OPENCODE_INSTALL_OK=1',
      ].join('\n'),
    );
    expect(already?.installOk).toBe(true);
    expect(already?.already).toBe(true);
    expect(already?.installMethod).toBe('termux-pkg');
    expect(already?.error).toBeNull();

    const failed = parseOpenCodeInstallOutput(
      [
        'OPENBOT_OPENCODE_STEP=update',
        'OPENBOT_OPENCODE_STEP=install',
        'OPENBOT_OPENCODE_STEP=verify',
        'OPENBOT_OPENCODE_FOUND=0',
        'OPENBOT_OPENCODE_CHECKED=0',
        'OPENBOT_OPENCODE_REJECTED=0',
        'OPENBOT_OPENCODE_SCAN_DONE=1',
        'OPENBOT_OPENCODE_LOG=\x1b[31mE: Unable to locate package opencode\x1b[0m',
        'OPENBOT_OPENCODE_ALREADY=0',
        'OPENBOT_OPENCODE_INSTALL_OK=0',
        'OPENBOT_OPENCODE_ERROR=pkg-install-failed-exit-100',
      ].join('\n'),
    );
    expect(failed?.installOk).toBe(false);
    expect(failed?.error).toBe('pkg-install-failed-exit-100');
    expect(failed?.steps).toEqual(['update', 'install', 'verify']);
    expect(failed?.log).toEqual(['E: Unable to locate package opencode']);
    expect(parseOpenCodeInstallOutput('OPENBOT_OPENCODE_FOUND=1\nOPENBOT_OPENCODE_SCAN_DONE=1')).toBeNull();
  });
});

describe('OpenCode setup shell scripts', () => {
  test('generated scripts pass bash -n', () => {
    const bash = Bun.which('bash');
    expect(bash).not.toBeNull();
    for (const script of [buildOpenCodeDetectScript(), buildOpenCodeInstallScript()]) {
      const proc = Bun.spawnSync([bash!, '-n'], { stdin: Buffer.from(script), stdout: 'pipe', stderr: 'pipe' });
      expect(proc.exitCode, proc.stderr.toString()).toBe(0);
    }
  });

  test('detect and install scripts use identity markers and Termux pkg install', () => {
    const detect = buildOpenCodeDetectScript();
    expect(detect).toContain('opencode[[:space:]]+v?[0-9]+\\.[0-9]+\\.[0-9]+');
    expect(detect).toContain('OpenCode'.replace(/OpenCode/, 'opencode') + '[[:space:]]+command');
    expect(detect).toContain('agent[[:space:]]+client[[:space:]]+protocol');
    expect(detect).toContain("find \"$HOME\" \"$PREFIX\" -xdev");
    const install = buildOpenCodeInstallScript();
    expect(install).toContain('pkg install -y opencode');
    expect(install).toContain('OPENBOT_OPENCODE_INSTALL_OK=1');
  });
});

describe('host OpenCode CLI identity checks', () => {
  test('accepts real OpenCode output and rejects lookalikes', () => {
    expect(parseOpenCodeVersionOutput('opencode v2.6.6')).toBe('2.6.6');
    expect(parseOpenCodeVersionOutput('opencode 2.5.1')).toBe('2.5.1');
    expect(parseOpenCodeVersionOutput('opencode-pty 0.6.0 (protocol 9)')).toBeNull();
    expect(parseOpenCodeVersionOutput('fake-opencode 1.2.3')).toBeNull();
    expect(parseOpenCodeVersionOutput('some other binary 1.2.3')).toBeNull();

    const realHelp = 'DESCRIPTION\n  OpenCode command line interface\n\nSUBCOMMANDS\n  acp                Start an Agent Client Protocol server';
    expect(hasOpenCodeHelpMarkers(realHelp)).toBe(true);
    expect(hasOpenCodeHelpMarkers('OpenCode command line interface\n  acp  Start a server')).toBe(true);
    expect(hasOpenCodeHelpMarkers('usage: opencode-pty [play|status] --version')).toBe(false);
    expect(hasOpenCodeHelpMarkers('OpenCode command line interface\n  no acp here')).toBe(false);
  });

  test('inspectOpenCodeCli verifies a real-shaped CLI and rejects a version-only impostor', async () => {
    const dir = makeDir();
    const good = join(dir, 'opencode');
    writeFileSync(
      good,
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "opencode v2.6.6"; exit 0; fi\n' +
        'if [ "$1" = "--help" ]; then echo "OpenCode command line interface"; echo "  acp  Start an Agent Client Protocol server"; exit 0; fi\nexit 1\n',
      { mode: 0o755 },
    );
    chmodSync(good, 0o755);
    const goodCheck = await inspectOpenCodeCli(good);
    expect(goodCheck.ok).toBe(true);
    expect(goodCheck.version).toBe('2.6.6');

    const impostor = join(dir, 'opencode-pty');
    writeFileSync(
      impostor,
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "opencode 9.9.9"; exit 0; fi\nif [ "$1" = "--help" ]; then echo "usage: fake"; exit 0; fi\nexit 1\n',
      { mode: 0o755 },
    );
    chmodSync(impostor, 0o755);
    const badCheck = await inspectOpenCodeCli(impostor);
    expect(badCheck.ok).toBe(false);
    expect(badCheck.error).toContain('not the OpenCode CLI');

    const pty = join(dir, 'opencode-pty-real');
    writeFileSync(
      pty,
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "opencode-pty 0.6.0 (protocol 9)"; exit 0; fi\nexit 0\n',
      { mode: 0o755 },
    );
    chmodSync(pty, 0o755);
    const ptyCheck = await inspectOpenCodeCli(pty);
    expect(ptyCheck.ok).toBe(false);
    expect(ptyCheck.error).toContain('unexpected --version output');
  });

  test('resolveOpenCodeCli scans every PATH entry and skips broken lookalikes', async () => {
    const brokenDir = makeDir();
    const realDir = makeDir();
    const real = join(realDir, 'opencode');
    writeFileSync(
      real,
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "opencode v2.6.6"; exit 0; fi\n' +
        'if [ "$1" = "--help" ]; then echo "OpenCode command line interface"; echo "  acp  Start an Agent Client Protocol server"; exit 0; fi\nexit 1\n',
      { mode: 0o755 },
    );
    chmodSync(real, 0o755);
    const broken = join(brokenDir, 'opencode');
    writeFileSync(
      broken,
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "opencode-pty 0.6.0 (protocol 9)"; exit 0; fi\nexit 0\n',
      { mode: 0o755 },
    );
    chmodSync(broken, 0o755);
    const pathEnv = [brokenDir, realDir, makeDir()].join(delimiter);
    expect(openCodeCandidatePaths('opencode', pathEnv)).toEqual([broken, real]);
    const resolution = await resolveOpenCodeCli('opencode', pathEnv);
    expect(resolution.ok).toBe(true);
    expect(resolution.path).toBe(real);
    expect(resolution.version).toBe('2.6.6');
    expect(resolution.error).toBeNull();
    expect(resolution.rejected).toHaveLength(1);
    expect(resolution.rejected[0]?.path).toBe(broken);

    const allBad = await resolveOpenCodeCli('opencode', brokenDir);
    expect(allBad.ok).toBe(false);
    expect(allBad.path).toBeNull();
    expect(allBad.rejected).toHaveLength(1);
    expect(allBad.error).toContain('not the OpenCode CLI');

    const missing = await resolveOpenCodeCli('opencode-does-not-exist-xyz', makeDir());
    expect(missing.ok).toBe(false);
    expect(missing.rejected).toEqual([]);
    expect(missing.error).toContain('not found in PATH');

    const missingPath = await resolveOpenCodeCli('/nonexistent/opencode-cli-xyz');
    expect(missingPath.ok).toBe(false);
    expect(missingPath.rejected).toEqual([]);
    expect(missingPath.error).toContain('not found');
  });
});
