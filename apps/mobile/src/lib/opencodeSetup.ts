import { runTermuxCommand } from '../../modules/termux-runner';
import { checkHostSetup, requestTermuxPermission, tailLines } from './hostSetup';
import {
  OPENCODE_INSTALL_TIMEOUT_MS,
  OPENCODE_SCAN_TIMEOUT_MS,
  buildOpenCodeDetectScript,
  buildOpenCodeInstallScript,
  parseOpenCodeDetection,
  parseOpenCodeInstallOutput,
  type OpenCodeDetection,
  type OpenCodeInstallResult,
} from './opencodeScripts';

export { requestTermuxPermission };
export type { OpenCodeDetection, OpenCodeInstallResult };

export class OpenCodeSetupError extends Error {
  code: string;
  stderr: string;
  constructor(code: string, message: string, stderr = '') {
    super(message);
    this.name = 'OpenCodeSetupError';
    this.code = code;
    this.stderr = stderr;
  }
}

function readinessError(reason: 'native-unavailable' | 'termux-missing' | 'permission-missing'): OpenCodeSetupError {
  const messages = {
    'native-unavailable': 'auto_setup_unavailable',
    'termux-missing': 'termux_missing',
    'permission-missing': 'termux_permission_missing',
  } as const;
  return new OpenCodeSetupError(reason, messages[reason]);
}

function commandError(result: {
  exitCode: number;
  stdout: string;
  stderr: string;
  err: number;
  errmsg: string;
}): OpenCodeSetupError {
  const raw = `${result.errmsg || ''} ${result.stderr || ''}`;
  const marker = (result.stderr || '').match(/OPENBOT_OPENCODE_ERROR=(.+)/);
  let message = marker?.[1]?.trim() || (result.errmsg || '').trim() || 'opencode_setup_failed';
  if (/allow-external-apps/i.test(raw)) message = 'termux_external_apps';
  return new OpenCodeSetupError(message, message, tailLines(result.stderr || result.stdout));
}

/**
 * Runs a thorough read-only scan inside Termux: PATH, Termux package metadata,
 * and $HOME/$PREFIX filesystem. Only a binary that passes both `--version` and
 * `--help` identity checks is accepted; lookalikes are reported as rejected.
 */
export async function runOpenCodeCheck(): Promise<OpenCodeDetection> {
  const check = checkHostSetup();
  if (!check.ok) throw readinessError(check.reason);

  let result;
  try {
    result = await runTermuxCommand(
      buildOpenCodeDetectScript(),
      OPENCODE_SCAN_TIMEOUT_MS,
      'Openbot OpenCode check',
      'Scans Termux for the real OpenCode CLI and verifies its --version and --help identity markers.',
    );
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : 'ERR_TERMUX_START';
    throw new OpenCodeSetupError(code, err?.message ?? String(err));
  }
  if (result.exitCode !== 0 || result.err !== -1) throw commandError(result);

  const detection = parseOpenCodeDetection(result.stdout);
  if (!detection) {
    throw new OpenCodeSetupError(
      'opencode_scan_invalid',
      'opencode_scan_invalid',
      tailLines(result.stderr || result.stdout),
    );
  }
  return detection;
}

/**
 * Verifies OpenCode first (no-op if a real CLI already exists), otherwise runs
 * `pkg update` + `pkg install -y opencode` inside Termux and re-verifies.
 */
export async function runOpenCodeInstall(): Promise<OpenCodeInstallResult> {
  const check = checkHostSetup();
  if (!check.ok) throw readinessError(check.reason);

  let result;
  try {
    result = await runTermuxCommand(
      buildOpenCodeInstallScript(),
      OPENCODE_INSTALL_TIMEOUT_MS,
      'Openbot OpenCode install',
      'Checks for the real OpenCode CLI, installs the official Termux opencode package if missing, then re-verifies it.',
    );
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : 'ERR_TERMUX_START';
    throw new OpenCodeSetupError(code, err?.message ?? String(err));
  }
  if (result.exitCode !== 0 || result.err !== -1) throw commandError(result);

  const parsed = parseOpenCodeInstallOutput(result.stdout);
  if (!parsed) {
    throw new OpenCodeSetupError(
      'opencode_install_invalid',
      'opencode_install_invalid',
      tailLines(result.stderr || result.stdout),
    );
  }
  if (!parsed.installOk) {
    const code = parsed.error || 'opencode_install_failed';
    const detail = tailLines(parsed.log.join('\n') || result.stderr || result.stdout);
    throw new OpenCodeSetupError(code, code, detail);
  }
  return parsed;
}
