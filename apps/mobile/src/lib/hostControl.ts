/**
 * Pure helpers for restarting the already-installed local host from the app.
 * Kept free of React Native / native-module imports so they can be unit tested
 * with `bun test`.
 */

export const HOST_START_TIMEOUT_MS = 60_000;
export const HOST_STARTED_MARKER = 'OPENBOT_HOST_STARTED=1';
export const HOST_START_ERROR_PREFIX = 'OPENBOT_START_ERROR=';

/**
 * Only loopback host URLs can be restarted from this phone. Parsed without the
 * `URL` global so it behaves identically in Hermes and bun.
 */
export function isLocalHostUrl(url: string): boolean {
  const raw = url.trim();
  if (!raw) return false;
  const match = /^(?:https?:\/\/)?(\[[^\]]+\]|[^/?#:]+)(?::\d+)?(?:[/?#]|$)/i.exec(raw);
  if (!match) return false;
  const hostname = match[1].toLowerCase();
  return (
    hostname === '127.0.0.1' ||
    hostname === 'localhost' ||
    hostname === '::1' ||
    hostname === '[::1]'
  );
}

/**
 * Fixed Termux script that starts the already-installed host bundle through
 * `openbot-host start --no-qr` and falls back to `restart` when the host is
 * stale. It never downloads anything and never prints the pairing URI/token to
 * stdout (only a single marker line is emitted on success).
 */
export function buildHostStartScript(): string {
  return `export PATH="$HOME/.bun/bin:$PREFIX/bin:$HOME/.opencode/bin:$PATH"
HOST_BUNDLE="$HOME/.local/share/openbot-mobile/app/host.js"
if ! command -v bun >/dev/null 2>&1; then
  printf 'OPENBOT_START_ERROR=bun_missing\\n' >&2
  exit 1
fi
if [ ! -f "$HOST_BUNDLE" ]; then
  printf 'OPENBOT_START_ERROR=host_not_installed\\n' >&2
  exit 1
fi
if out="$(bun "$HOST_BUNDLE" start --no-qr 2>&1)"; then
  printf 'OPENBOT_HOST_STARTED=1\\n'
  exit 0
fi
if out="$(bun "$HOST_BUNDLE" restart --no-qr 2>&1)"; then
  printf 'OPENBOT_HOST_STARTED=1\\n'
  exit 0
fi
printf '%s\\n' "$out" >&2
printf 'OPENBOT_START_ERROR=start_failed\\n' >&2
exit 1
`;
}

export function parseHostStartErrorCode(stderr: string): string | null {
  for (const line of stderr.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith(HOST_START_ERROR_PREFIX)) continue;
    const code = trimmed.slice(HOST_START_ERROR_PREFIX.length).trim();
    if (code) return code;
  }
  return null;
}

export function hasHostStartedMarker(stdout: string): boolean {
  return stdout.split('\n').some((line) => line.trim() === HOST_STARTED_MARKER);
}

export type HostStartErrorAction = 'install-termux' | 'app-settings' | 'open-termux';

export interface HostStartErrorInfo {
  messageKey: string;
  showCommands?: boolean;
  action?: HostStartErrorAction;
  /** Append the redacted technical detail (last lines of stderr). */
  showDetail?: boolean;
}

const EXTERNAL_APPS_COMMANDS =
  "echo 'allow-external-apps=true' >> ~/.termux/termux.properties\ntermux-reload-settings";

export const ALLOW_EXTERNAL_APPS_COMMANDS = EXTERNAL_APPS_COMMANDS;

/** Map a HostSetupError code from runHostStart() to UI copy and follow-up actions. */
export function describeHostStartError(code: string): HostStartErrorInfo {
  switch (code) {
    case 'native-unavailable':
      return { messageKey: 'autoSetupNativeUnavailable' };
    case 'termux-missing':
    case 'termux_missing':
    case 'ERR_TERMUX_NOT_INSTALLED':
      return { messageKey: 'autoSetupTermuxMissingBody', action: 'install-termux' };
    case 'permission-missing':
    case 'termux_permission_missing':
    case 'ERR_TERMUX_PERMISSION':
      return { messageKey: 'autoSetupPermissionBody', action: 'app-settings' };
    case 'termux_external_apps':
      return {
        messageKey: 'autoSetupExternalAppsBody',
        showCommands: true,
        action: 'open-termux',
      };
    case 'ERR_TERMUX_TIMEOUT':
      return { messageKey: 'hostStartTimeout' };
    case 'host_not_installed':
    case 'bun_missing':
      return { messageKey: 'hostStartMissingDeps' };
    case 'host_start_unreachable':
      return { messageKey: 'hostStartUnreachable' };
    case 'start_failed':
    case 'host_start_failed':
    case 'ERR_TERMUX_START':
    case 'ERR_TERMUX_NO_RESULT':
      return { messageKey: 'hostStartFailed', showDetail: true };
    default:
      return { messageKey: 'hostStartFailed', showDetail: true };
  }
}
