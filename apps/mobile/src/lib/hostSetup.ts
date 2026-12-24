import { PermissionsAndroid, Platform } from 'react-native';
import { parsePairingPayload, type PairingPayload } from '@openbot-mobile/contracts';
import {
  hasTermuxPermission,
  isNativeAvailable,
  isTermuxInstalled,
  runTermuxCommand,
} from '../../modules/termux-runner';
import {
  HOST_START_TIMEOUT_MS,
  buildHostStartScript,
  hasHostStartedMarker,
  parseHostStartErrorCode,
} from './hostControl';

export const HOST_RELEASE_BASE =
  process.env.EXPO_PUBLIC_HOST_RELEASE_BASE?.replace(/\/+$/, '') ||
  'https://github.com/m77460289-gif/openbot-mobile/releases/latest/download';

const TERMUX_PERMISSION = 'com.termux.permission.RUN_COMMAND';
const SETUP_TIMEOUT_MS = 30 * 60 * 1000;

export class HostSetupError extends Error {
  code: string;
  stderr: string;
  constructor(code: string, message: string, stderr = '') {
    super(message);
    this.name = 'HostSetupError';
    this.code = code;
    this.stderr = stderr;
  }
}

export type HostSetupCheck =
  | { ok: true }
  | { ok: false; reason: 'native-unavailable' | 'termux-missing' | 'permission-missing' };

export function checkHostSetup(): HostSetupCheck {
  if (Platform.OS !== 'android' || !isNativeAvailable()) {
    return { ok: false, reason: 'native-unavailable' };
  }
  if (!isTermuxInstalled()) {
    return { ok: false, reason: 'termux-missing' };
  }
  if (!hasTermuxPermission()) {
    return { ok: false, reason: 'permission-missing' };
  }
  return { ok: true };
}

export async function requestTermuxPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  if (!isTermuxInstalled()) return false;
  if (hasTermuxPermission()) return true;
  try {
    const result = await PermissionsAndroid.request(TERMUX_PERMISSION as never, {
      title: 'اجازه اجرای فرمان در Termux',
      message:
        'برای راه‌اندازی خودکار هاست و بررسی/نصب OpenCode، Openbot Mobile باید بتواند دستورها را در Termux اجرا کند.',
      buttonPositive: 'اجازه می‌دهم',
      buttonNegative: 'انصراف',
    });
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export function redactSetupOutput(text: string): string {
  return text
    .replace(/(token=)[A-Za-z0-9_\-]+/g, '$1***')
    .replace(/openbotmobile:\/\/pair\?[^\s]+/g, 'openbotmobile://pair?…')
    .replace(/[A-Za-z0-9_\-]{32,}/g, '***');
}

export function tailLines(text: string, count = 8, maxChars = 1200): string {
  const lines = text
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);
  const tail = lines.slice(-count).join('\n');
  const redacted = redactSetupOutput(tail);
  return redacted.length > maxChars ? redacted.slice(-maxChars) : redacted;
}

/**
 * Shell script executed inside Termux via the RUN_COMMAND intent.
 * It bootstraps Bun if needed, downloads the installer + checksums from the
 * official GitHub release, verifies SHA-256, installs/starts the host and
 * prints a single OPENBOT_PAIRING=... line on stdout.
 */
export function buildSetupScript(releaseBase: string): string {
  const quotedBase = `'${releaseBase.replace(/'/g, `'\\''`)}'`;
  return `set -euo pipefail
export PATH="$HOME/.bun/bin:$PREFIX/bin:$HOME/.opencode/bin:$PATH"
BASE=${quotedBase}
TMP="$HOME/.cache/openbot-setup"
mkdir -p "$TMP"
step() { printf 'OPENBOT_SETUP_STEP=%s\\n' "$1"; }
fail() { printf 'OPENBOT_SETUP_ERROR=%s\\n' "$1" >&2; exit 1; }
if ! command -v curl >/dev/null 2>&1; then
  step "install-curl"
  pkg update -y >/dev/null 2>&1 || true
  pkg install -y curl >/dev/null 2>&1 || fail "curl is missing and pkg install curl failed"
fi
if ! command -v bun >/dev/null 2>&1; then
  step "install-bun"
  if ! command -v unzip >/dev/null 2>&1; then
    pkg install -y unzip >/dev/null 2>&1 || true
  fi
  curl -fsSL https://bun.sh/install | bash >/dev/null 2>&1 || fail "bun install failed"
  export PATH="$HOME/.bun/bin:$PATH"
fi
command -v bun >/dev/null 2>&1 || fail "bun is not available after install"
step "download"
curl -fsSL "$BASE/SHA256SUMS.txt" -o "$TMP/SHA256SUMS.txt" || fail "download checksums failed"
curl -fsSL "$BASE/install-host.sh" -o "$TMP/install-host.sh" || fail "download installer failed"
expected="$(grep -E '[[:space:]]install-host\\.sh$' "$TMP/SHA256SUMS.txt" | head -n1 | awk '{print $1}')"
[ -n "$expected" ] || fail "checksum entry for install-host.sh missing"
actual="$(FILE="$TMP/install-host.sh" bun -e 'const fs=require("fs"),c=require("crypto");process.stdout.write(c.createHash("sha256").update(fs.readFileSync(process.env.FILE)).digest("hex"))')"
[ "$expected" = "$actual" ] || fail "checksum mismatch for install-host.sh"
step "install"
OPENBOT_RELEASE_BASE="$BASE" bash "$TMP/install-host.sh" >&2 || fail "host installer failed"
step "start"
HOST_BUNDLE="$HOME/.local/share/openbot-mobile/app/host.js"
[ -f "$HOST_BUNDLE" ] || fail "host bundle missing after install"
bun "$HOST_BUNDLE" restart --no-qr >&2 || fail "host start failed"
PAIRING="$(bun "$HOST_BUNDLE" pair --no-qr 2>/dev/null | grep -m1 '^openbotmobile://pair' || true)"
[ -n "$PAIRING" ] || fail "host pairing URI not found"
printf 'OPENBOT_SETUP_OK=1\\nOPENBOT_PAIRING=%s\\n' "$PAIRING"
`;
}

export interface HostSetupResult {
  pairing: PairingPayload;
  pairingUri: string;
}

export function parseSetupResult(stdout: string): HostSetupResult | null {
  for (const line of stdout.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('OPENBOT_PAIRING=')) continue;
    const uri = trimmed.slice('OPENBOT_PAIRING='.length).trim();
    const pairing = parsePairingPayload(uri);
    if (pairing) return { pairing, pairingUri: uri };
  }
  return null;
}

export async function runHostSetup(): Promise<HostSetupResult> {
  const check = checkHostSetup();
  if (!check.ok) {
    const messages: Record<typeof check.reason, string> = {
      'native-unavailable': 'auto_setup_unavailable',
      'termux-missing': 'termux_missing',
      'permission-missing': 'termux_permission_missing',
    };
    throw new HostSetupError(check.reason, messages[check.reason]);
  }
  const script = buildSetupScript(HOST_RELEASE_BASE);
  let result;
  try {
    result = await runTermuxCommand(
      script,
      SETUP_TIMEOUT_MS,
      'Openbot host setup',
      'Downloads and verifies the Openbot host bundle from the official GitHub release, installs it, starts the local host and prints the pairing URI.',
    );
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : 'ERR_TERMUX_START';
    throw new HostSetupError(code, err?.message ?? String(err));
  }
  if (result.exitCode !== 0 || result.err !== -1) {
    const detail = tailLines(result.stderr || result.errmsg || result.stdout);
    const marker = (result.stderr || '').match(/OPENBOT_SETUP_ERROR=(.+)/);
    const rawErr = `${result.errmsg || ''} ${result.stderr || ''}`;
    let message = marker?.[1]?.trim() || (result.errmsg || '').trim() || 'host_setup_failed';
    if (/allow-external-apps/i.test(rawErr)) {
      message = 'termux_external_apps';
    }
    throw new HostSetupError(message, message, detail);
  }
  const parsed = parseSetupResult(result.stdout);
  if (!parsed) {
    throw new HostSetupError('host_pairing_missing', 'host_pairing_missing', tailLines(result.stderr || result.stdout));
  }
  return parsed;
}

/**
 * Start (or restart) the already-installed local host through Termux
 * RUN_COMMAND without downloading anything or opening the Termux UI.
 */
export async function runHostStart(): Promise<void> {
  const check = checkHostSetup();
  if (!check.ok) {
    throw new HostSetupError(check.reason, check.reason);
  }
  let result;
  try {
    result = await runTermuxCommand(
      buildHostStartScript(),
      HOST_START_TIMEOUT_MS,
      'Openbot host start',
      'Starts the installed Openbot host on 127.0.0.1 inside Termux without opening the terminal.',
    );
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : 'ERR_TERMUX_START';
    throw new HostSetupError(code, err?.message ?? String(err));
  }
  if (result.exitCode !== 0 || result.err !== -1) {
    const detail = tailLines(result.stderr || result.errmsg || result.stdout);
    const marker = parseHostStartErrorCode(result.stderr || '');
    const rawErr = `${result.errmsg || ''} ${result.stderr || ''}`;
    let message = marker || (result.errmsg || '').trim() || 'host_start_failed';
    if (/allow-external-apps/i.test(rawErr)) {
      message = 'termux_external_apps';
    }
    throw new HostSetupError(message, message, detail);
  }
  if (!hasHostStartedMarker(result.stdout)) {
    throw new HostSetupError('host_start_failed', 'host_start_failed', tailLines(result.stderr || result.stdout));
  }
}
