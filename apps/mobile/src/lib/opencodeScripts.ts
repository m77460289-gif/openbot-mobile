/**
 * Pure helpers shared by the OpenCode setup UI and Termux scripts.
 *
 * Kept free of React Native / Expo imports so the script builders and output
 * parsers can be unit-tested directly (see apps/host/test/opencode-setup.test.ts).
 *
 * Detection contract:
 *  - scans PATH, Termux dpkg metadata and $HOME/$PREFIX for executable
 *    opencode / opencode.exe / opencode-* files
 *  - rejects candidates unless `--version` exits 0 with an OpenCode + semver
 *    marker AND `--help` exits 0 with the OpenCode CLI + ACP markers
 *  - emits OPENBOT_OPENCODE_* marker lines on stdout
 */

export type OpenCodeDetectMethod = 'termux-pkg' | 'path' | 'filesystem' | (string & {});

export interface OpenCodeRejectedCandidate {
  path: string;
  reason: string;
}

export interface OpenCodeDetection {
  found: boolean;
  path: string | null;
  version: string | null;
  method: OpenCodeDetectMethod | null;
  packageStatus: string | null;
  packageVersion: string | null;
  checked: number;
  rejectedCount: number;
  rejected: OpenCodeRejectedCandidate[];
}

export interface OpenCodeInstallResult {
  detection: OpenCodeDetection;
  installOk: boolean;
  already: boolean;
  installMethod: string | null;
  error: string | null;
  log: string[];
  steps: string[];
}

export const OPENCODE_SCAN_TIMEOUT_MS = 120_000;
export const OPENCODE_INSTALL_TIMEOUT_MS = 30 * 60 * 1000;

const OPENCODE_SHELL_LIB = `PREFIX="\${PREFIX:-/data/data/com.termux/files/usr}"
HOME="\${HOME:-/data/data/com.termux/files/home}"
export PREFIX HOME
export PATH="$PREFIX/bin:$HOME/.bun/bin:$HOME/.local/bin:$HOME/.opencode/bin:$PATH"
OC_TMP="\${TMPDIR:-$PREFIX/tmp}"
OC_TMP_OUT="$(mktemp "$OC_TMP/openbot-opencode-scan.XXXXXX" 2>/dev/null || mktemp)"
trap 'rm -f "$OC_TMP_OUT"' EXIT

oc_clean() {
  printf '%s' "$1" | tr -d '\\r' | sed -E 's/\\x1B\\[[0-9;]*[A-Za-z]//g'
}

oc_run_limited() {
  if command -v timeout >/dev/null 2>&1; then
    timeout 8 "$@"
  else
    "$@"
  fi
}

oc_try_version() {
  local cand="$1" rc
  oc_run_limited "$cand" --version </dev/null >"$OC_TMP_OUT" 2>&1
  rc=$?
  OC_OUT="$(oc_clean "$(head -c 4096 "$OC_TMP_OUT" 2>/dev/null)")"
  if [ "$rc" -eq 124 ] || [ "$rc" -eq 137 ]; then OC_REASON="version-timeout"; return 1; fi
  if [ "$rc" -ne 0 ]; then OC_REASON="version-exit-$rc"; return 1; fi
  if ! printf '%s\\n' "$OC_OUT" | grep -Eqi '(^|[^A-Za-z0-9_-])opencode[[:space:]]+v?[0-9]+\\.[0-9]+\\.[0-9]+'; then
    OC_REASON="version-marker-missing"
    return 1
  fi
  OC_VERSION="$(printf '%s\\n' "$OC_OUT" | grep -Eoi '(^|[^A-Za-z0-9_-])opencode[[:space:]]+v?[0-9]+\\.[0-9]+\\.[0-9]+([-+][0-9A-Za-z.-]+)?' | head -n1 | grep -Eo '[0-9]+\\.[0-9]+\\.[0-9]+([-+][0-9A-Za-z.-]+)?' | head -n1)"
  if [ -z "$OC_VERSION" ]; then OC_REASON="version-marker-missing"; return 1; fi
  return 0
}

oc_try_help() {
  local cand="$1" rc
  oc_run_limited "$cand" --help </dev/null >"$OC_TMP_OUT" 2>&1
  rc=$?
  OC_HELP="$(oc_clean "$(head -c 65536 "$OC_TMP_OUT" 2>/dev/null)")"
  if [ "$rc" -eq 124 ] || [ "$rc" -eq 137 ]; then OC_REASON="help-timeout"; return 1; fi
  if [ "$rc" -ne 0 ]; then OC_REASON="help-exit-$rc"; return 1; fi
  if ! printf '%s\\n' "$OC_HELP" | grep -Eqi 'opencode[[:space:]]+command[[:space:]]+line[[:space:]]+interface'; then
    OC_REASON="help-marker-missing"
    return 1
  fi
  if ! printf '%s\\n' "$OC_HELP" | grep -Eqi 'agent[[:space:]]+client[[:space:]]+protocol'; then
    if ! printf '%s\\n' "$OC_HELP" | grep -Eq '^[[:space:]]+acp([[:space:]]|$)'; then
      OC_REASON="acp-marker-missing"
      return 1
    fi
  fi
  return 0
}

oc_validate() {
  local cand="$1"
  OC_VERSION=""
  if [ ! -f "$cand" ]; then OC_REASON="not-a-file"; return 1; fi
  if [ ! -x "$cand" ]; then OC_REASON="not-executable"; return 1; fi
  oc_try_version "$cand" || return 1
  oc_try_help "$cand" || return 1
  return 0
}

OC_CANDIDATES=()
OC_SEEN=""
oc_add_candidate() {
  local cand="$1" real=""
  [ -n "$cand" ] || return 0
  [ -f "$cand" ] || return 0
  [ -x "$cand" ] || return 0
  real="$(readlink -f "$cand" 2>/dev/null || printf '%s' "$cand")"
  case "$OC_SEEN" in
    *"|$real|"*) return 0 ;;
  esac
  OC_SEEN="$OC_SEEN|$real|"
  OC_CANDIDATES+=("$cand")
}

oc_scan() {
  OC_FOUND=0
  OC_FOUND_PATH=""
  OC_FOUND_VERSION=""
  OC_FOUND_METHOD=""
  OC_CHECKED=0
  OC_REJECTED=0
  OC_REJECTED_ITEMS=()
  OC_CANDIDATES=()
  OC_SEEN=""
  OC_PKG_STATUS=""
  OC_PKG_VERSION=""
  OC_PKG_BIN=""

  if command -v dpkg-query >/dev/null 2>&1; then
    pkg_line="$(dpkg-query -W -f='\${Status}\\t\${Version}\\t\${Architecture}\\n' opencode 2>/dev/null | head -n1 || true)"
    case "$pkg_line" in
      *"install ok installed"*)
        OC_PKG_STATUS="installed"
        OC_PKG_VERSION="$(printf '%s\\n' "$pkg_line" | cut -f2)"
        if [ -f "$PREFIX/bin/opencode" ]; then OC_PKG_BIN="$PREFIX/bin/opencode"; fi
        ;;
      *"deinstall ok config-files"*) OC_PKG_STATUS="config-files" ;;
    esac
  fi

  local path_cand=""
  path_cand="$(command -v opencode 2>/dev/null || true)"
  oc_add_candidate "$path_cand"
  oc_add_candidate "$OC_PKG_BIN"
  oc_add_candidate "$PREFIX/bin/opencode"

  local f
  while IFS= read -r f; do
    oc_add_candidate "$f"
  done < <(find "$HOME" "$PREFIX" -xdev \\( -name 'opencode' -o -name 'opencode.exe' -o -name 'opencode-*' \\) \\( -type f -o -type l \\) -perm /111 2>/dev/null | sort)

  local cand
  for cand in "\${OC_CANDIDATES[@]}"; do
    OC_CHECKED=$((OC_CHECKED + 1))
    if oc_validate "$cand"; then
      if [ "$OC_FOUND" -eq 0 ]; then
        OC_FOUND=1
        OC_FOUND_PATH="$cand"
        OC_FOUND_VERSION="$OC_VERSION"
        local real_cand="" real_pkg=""
        real_cand="$(readlink -f "$cand" 2>/dev/null || printf '%s' "$cand")"
        if [ -n "$OC_PKG_BIN" ]; then real_pkg="$(readlink -f "$OC_PKG_BIN" 2>/dev/null || printf '%s' "$OC_PKG_BIN")"; fi
        if [ -n "$real_pkg" ] && [ "$real_cand" = "$real_pkg" ]; then
          OC_FOUND_METHOD="termux-pkg"
        elif [ "$cand" = "$path_cand" ]; then
          OC_FOUND_METHOD="path"
        else
          OC_FOUND_METHOD="filesystem"
        fi
      fi
    else
      OC_REJECTED=$((OC_REJECTED + 1))
      OC_REJECTED_ITEMS+=("$cand|$OC_REASON")
    fi
  done
}

oc_emit() {
  printf 'OPENBOT_OPENCODE_FOUND=%s\\n' "$OC_FOUND"
  printf 'OPENBOT_OPENCODE_CHECKED=%s\\n' "$OC_CHECKED"
  printf 'OPENBOT_OPENCODE_REJECTED=%s\\n' "$OC_REJECTED"
  if [ -n "$OC_FOUND_PATH" ]; then printf 'OPENBOT_OPENCODE_PATH=%s\\n' "$OC_FOUND_PATH"; fi
  if [ -n "$OC_FOUND_VERSION" ]; then printf 'OPENBOT_OPENCODE_VERSION=%s\\n' "$OC_FOUND_VERSION"; fi
  if [ -n "$OC_FOUND_METHOD" ]; then printf 'OPENBOT_OPENCODE_METHOD=%s\\n' "$OC_FOUND_METHOD"; fi
  if [ -n "$OC_PKG_STATUS" ]; then printf 'OPENBOT_OPENCODE_PKG_STATUS=%s\\n' "$OC_PKG_STATUS"; fi
  if [ -n "$OC_PKG_VERSION" ]; then printf 'OPENBOT_OPENCODE_PKG_VERSION=%s\\n' "$OC_PKG_VERSION"; fi
  local item
  for item in "\${OC_REJECTED_ITEMS[@]}"; do
    printf 'OPENBOT_OPENCODE_REJECTED_ITEM=%s\\n' "$item"
  done
  printf 'OPENBOT_OPENCODE_SCAN_DONE=1\\n'
}`;

/** Builds the read-only detection script run inside Termux via RUN_COMMAND. */
export function buildOpenCodeDetectScript(): string {
  return `${OPENCODE_SHELL_LIB}

oc_scan
oc_emit
`;
}

/** Builds the auto-install script: verify first, then install via Termux pkg. */
export function buildOpenCodeInstallScript(): string {
  return `${OPENCODE_SHELL_LIB}

oc_step() {
  printf 'OPENBOT_OPENCODE_STEP=%s\\n' "$1"
}

oc_emit_log_tail() {
  [ -f "$OC_LOG" ] || return 0
  oc_clean "$(tail -c 20000 "$OC_LOG" | tr -d '\\r')" | grep -v '^[[:space:]]*$' | tail -n 12 | while IFS= read -r line; do
    printf 'OPENBOT_OPENCODE_LOG=%s\\n' "$line"
  done
}

oc_scan
if [ "$OC_FOUND" -eq 1 ]; then
  oc_emit
  printf 'OPENBOT_OPENCODE_ALREADY=1\\n'
  printf 'OPENBOT_OPENCODE_INSTALL_METHOD=%s\\n' "$OC_FOUND_METHOD"
  printf 'OPENBOT_OPENCODE_INSTALL_OK=1\\n'
  exit 0
fi

if ! command -v pkg >/dev/null 2>&1; then
  oc_emit
  printf 'OPENBOT_OPENCODE_ALREADY=0\\n'
  printf 'OPENBOT_OPENCODE_INSTALL_OK=0\\n'
  printf 'OPENBOT_OPENCODE_ERROR=pkg-not-found\\n'
  exit 0
fi

OC_LOG="$(mktemp "$OC_TMP/openbot-opencode-install.XXXXXX" 2>/dev/null || mktemp)"
trap 'rm -f "$OC_TMP_OUT" "$OC_LOG"' EXIT

oc_step "update"
pkg update -y >>"$OC_LOG" 2>&1 || true

oc_step "install"
DEBIAN_FRONTEND=noninteractive APT_LISTCHANGES_FRONTEND=none pkg install -y opencode >>"$OC_LOG" 2>&1
OC_INSTALL_RC=$?
hash -r 2>/dev/null || true

oc_step "verify"
oc_scan
oc_emit
if [ "$OC_FOUND" -eq 1 ]; then
  printf 'OPENBOT_OPENCODE_ALREADY=0\\n'
  printf 'OPENBOT_OPENCODE_INSTALL_METHOD=termux-pkg\\n'
  printf 'OPENBOT_OPENCODE_INSTALL_OK=1\\n'
  exit 0
fi
oc_emit_log_tail
printf 'OPENBOT_OPENCODE_ALREADY=0\\n'
printf 'OPENBOT_OPENCODE_INSTALL_OK=0\\n'
if [ "$OC_INSTALL_RC" -ne 0 ]; then
  printf 'OPENBOT_OPENCODE_ERROR=pkg-install-failed-exit-%s\\n' "$OC_INSTALL_RC"
else
  printf 'OPENBOT_OPENCODE_ERROR=verify-failed-after-install\\n'
fi
exit 0
`;
}

function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');
}

interface ParsedMarkers {
  single: Map<string, string>;
  multi: Map<string, string[]>;
}

function parseMarkers(stdout: string): ParsedMarkers {
  const single = new Map<string, string>();
  const multi = new Map<string, string[]>();
  for (const rawLine of stdout.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line.startsWith('OPENBOT_OPENCODE_')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq);
    const value = line.slice(eq + 1);
    single.set(key, value);
    const list = multi.get(key);
    if (list) list.push(value);
    else multi.set(key, [value]);
  }
  return { single, multi };
}

function nonEmpty(value: string | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseCount(value: string | undefined): number | null {
  if (value == null) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** Parses the stdout of buildOpenCodeDetectScript(); returns null if incomplete. */
export function parseOpenCodeDetection(stdout: string): OpenCodeDetection | null {
  const markers = parseMarkers(stdout);
  if (markers.single.get('OPENBOT_OPENCODE_SCAN_DONE') !== '1') return null;
  const rejected = (markers.multi.get('OPENBOT_OPENCODE_REJECTED_ITEM') ?? []).map((item) => {
    const sep = item.lastIndexOf('|');
    if (sep < 0) return { path: item, reason: 'rejected' };
    return { path: item.slice(0, sep), reason: item.slice(sep + 1) };
  });
  const rejectedCount = parseCount(markers.single.get('OPENBOT_OPENCODE_REJECTED')) ?? rejected.length;
  return {
    found: markers.single.get('OPENBOT_OPENCODE_FOUND') === '1',
    path: nonEmpty(markers.single.get('OPENBOT_OPENCODE_PATH')),
    version: nonEmpty(markers.single.get('OPENBOT_OPENCODE_VERSION')),
    method: nonEmpty(markers.single.get('OPENBOT_OPENCODE_METHOD')) as OpenCodeDetectMethod | null,
    packageStatus: nonEmpty(markers.single.get('OPENBOT_OPENCODE_PKG_STATUS')),
    packageVersion: nonEmpty(markers.single.get('OPENBOT_OPENCODE_PKG_VERSION')),
    checked: parseCount(markers.single.get('OPENBOT_OPENCODE_CHECKED')) ?? 0,
    rejectedCount,
    rejected,
  };
}

/** Parses the stdout of buildOpenCodeInstallScript(); returns null if incomplete. */
export function parseOpenCodeInstallOutput(stdout: string): OpenCodeInstallResult | null {
  const markers = parseMarkers(stdout);
  const rawOk = markers.single.get('OPENBOT_OPENCODE_INSTALL_OK');
  if (rawOk !== '0' && rawOk !== '1') return null;
  const detection = parseOpenCodeDetection(stdout);
  if (!detection) return null;
  return {
    detection,
    installOk: rawOk === '1',
    already: markers.single.get('OPENBOT_OPENCODE_ALREADY') === '1',
    installMethod: nonEmpty(markers.single.get('OPENBOT_OPENCODE_INSTALL_METHOD')),
    error: nonEmpty(markers.single.get('OPENBOT_OPENCODE_ERROR')),
    log: (markers.multi.get('OPENBOT_OPENCODE_LOG') ?? []).map(stripAnsi),
    steps: (markers.multi.get('OPENBOT_OPENCODE_STEP') ?? []).filter((step) => step.trim().length > 0),
  };
}
