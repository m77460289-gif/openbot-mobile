#!/bin/sh
# Re-exec under bash when started by a POSIX sh (this script uses bash features).
if [ -z "${BASH_VERSION:-}" ]; then exec bash "$0" "$@"; fi
# Openbot Mobile — standalone host installer (no repository clone required).
#
# Downloads the official host.js bundle + SHA256SUMS.txt from the latest GitHub
# release (or OPENBOT_RELEASE_BASE), verifies the SHA-256 checksum, installs the
# bundle into ~/.local/share/openbot-mobile/app/host.js and writes the
# "$PREFIX/bin/openbot-host" wrapper. If Bun or OpenCode are missing it tries to
# install them (OpenCode via the official Termux package with pkg on Termux, or
# with the official installer on Linux).
#
# Environment overrides:
#   OPENBOT_RELEASE_BASE  base URL containing host.js + SHA256SUMS.txt
#                         (default: latest GitHub release download URL)
#   OPENBOT_INSTALL_DIR   where host.js is installed (default: ~/.local/share/openbot-mobile/app)
#   OPENBOT_HOST_BUNDLE   use a local prebuilt host.js instead of downloading
#   PREFIX                wrapper target directory prefix (Termux sets this automatically)
#
# Usage:
#   install-host.sh [--start] [--no-prereqs]
#   curl -fsSL <release>/install-host.sh | bash -s -- --start

set -euo pipefail

START_AFTER=0
INSTALL_PREREQS=1
for arg in "$@"; do
  case "$arg" in
    --start) START_AFTER=1 ;;
    --no-prereqs) INSTALL_PREREQS=0 ;;
    -h|--help)
      sed -n '2,23p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

RELEASE_BASE="${OPENBOT_RELEASE_BASE:-https://github.com/m77460289-gif/openbot-mobile/releases/latest/download}"
RELEASE_BASE="${RELEASE_BASE%/}"
if [ -z "${PREFIX:-}" ]; then
  if [ -d /data/data/com.termux/files/usr ]; then
    PREFIX=/data/data/com.termux/files/usr
  else
    PREFIX=/usr/local
  fi
fi
BIN_DIR="$PREFIX/bin"
INSTALL_DIR="${OPENBOT_INSTALL_DIR:-$HOME/.local/share/openbot-mobile/app}"
HOST_BUNDLE="$INSTALL_DIR/host.js"
WRAPPER="$BIN_DIR/openbot-host"
# Keep the official Termux package ahead of a possibly broken ~/.opencode/bin
# binary left by the Linux installer (glibc/musl binaries cannot run on Android).
export PATH="$HOME/.bun/bin:$PREFIX/bin:$HOME/.opencode/bin:$PATH"

say() { printf '%s\n' "$*"; }
warn() { printf 'Warning: %s\n' "$*" >&2; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

oc_run() {
  if command -v timeout >/dev/null 2>&1; then timeout 8 "$@"; else "$@"; fi
}

# A real OpenCode CLI must report OpenCode + semver on --version and the
# OpenCode CLI + ACP markers on --help; reject similarly named lookalikes.
opencode_bin_valid() {
  [ -n "$1" ] && [ -x "$1" ] || return 1
  oc_ver="$(oc_run "$1" --version </dev/null 2>&1 || true)"
  printf '%s\n' "$oc_ver" | grep -Eqi '(^|[^A-Za-z0-9_-])opencode[[:space:]]+v?[0-9]+\.[0-9]+\.[0-9]+' || return 1
  oc_help="$(oc_run "$1" --help </dev/null 2>&1 || true)"
  printf '%s\n' "$oc_help" | grep -Eqi 'opencode[[:space:]]+command[[:space:]]+line[[:space:]]+interface' || return 1
  printf '%s\n' "$oc_help" | grep -Eqi 'agent[[:space:]]+client[[:space:]]+protocol' || \
    printf '%s\n' "$oc_help" | grep -Eq '^[[:space:]]+acp([[:space:]]|$)' || return 1
  return 0
}

# 1. Prerequisites -----------------------------------------------------------
if ! command -v curl >/dev/null 2>&1; then
  if [ "$INSTALL_PREREQS" = "1" ] && command -v pkg >/dev/null 2>&1; then
    say "Installing curl…"
    pkg install -y curl >/dev/null 2>&1 || die "Failed to install curl with pkg"
  else
    die "curl is not installed"
  fi
fi

if ! command -v bun >/dev/null 2>&1; then
  if [ "$INSTALL_PREREQS" = "1" ]; then
    say "Installing Bun…"
    if ! command -v unzip >/dev/null 2>&1 && command -v pkg >/dev/null 2>&1; then
      pkg install -y unzip >/dev/null 2>&1 || true
    fi
    curl -fsSL https://bun.sh/install | bash >/dev/null 2>&1 || die "Bun installation failed"
    export PATH="$HOME/.bun/bin:$PATH"
  else
    die "Bun is not installed. Install it first: curl -fsSL https://bun.sh/install | bash"
  fi
fi
command -v bun >/dev/null 2>&1 || die "Bun is not available after installation"
say "✓ Bun $(bun --version)"

resolved_opencode="$(command -v opencode 2>/dev/null || true)"
if [ "$INSTALL_PREREQS" = "1" ] && ! opencode_bin_valid "$resolved_opencode"; then
  if command -v pkg >/dev/null 2>&1; then
    say "Installing OpenCode CLI from the official Termux repository (pkg install -y opencode)…"
    OPENCODE_LOG="$(mktemp "${TMPDIR:-/tmp}/openbot-opencode.XXXXXX" 2>/dev/null || echo /dev/null)"
    pkg update -y >>"$OPENCODE_LOG" 2>&1 || true
    if DEBIAN_FRONTEND=noninteractive pkg install -y opencode >>"$OPENCODE_LOG" 2>&1; then
      hash -r 2>/dev/null || true
    else
      warn "OpenCode CLI installation failed (pkg install -y opencode)."
      tail -n 5 "$OPENCODE_LOG" >&2 2>/dev/null || true
    fi
    rm -f "$OPENCODE_LOG" 2>/dev/null || true
  else
    say "Installing OpenCode CLI…"
    if curl -fsSL https://opencode.ai/install | bash >/dev/null 2>&1; then
      export PATH="$PREFIX/bin:$HOME/.opencode/bin:$PATH"
      hash -r 2>/dev/null || true
    else
      warn "OpenCode CLI installation failed; the host will start but agents cannot run turns until OpenCode is installed."
    fi
  fi
  resolved_opencode="$(command -v opencode 2>/dev/null || true)"
fi
if opencode_bin_valid "$resolved_opencode"; then
  opencode_ver="$(oc_run "$resolved_opencode" --version </dev/null 2>/dev/null | head -n1 | tr -d '\r')"
  say "✓ OpenCode CLI found: $resolved_opencode (${opencode_ver:-version unknown})"
else
  if command -v pkg >/dev/null 2>&1; then
    warn "OpenCode CLI was not found. Install it in Termux with: pkg update && pkg install -y opencode"
  else
    warn "OpenCode CLI was not found. Install it with: curl -fsSL https://opencode.ai/install | bash"
  fi
fi

# 2. Download + verify bundle ------------------------------------------------
mkdir -p "$INSTALL_DIR"
if [ -n "${OPENBOT_HOST_BUNDLE:-}" ]; then
  [ -f "$OPENBOT_HOST_BUNDLE" ] || die "OPENBOT_HOST_BUNDLE does not exist: $OPENBOT_HOST_BUNDLE"
  cp "$OPENBOT_HOST_BUNDLE" "$HOST_BUNDLE.tmp"
  say "✓ Using prebuilt bundle $OPENBOT_HOST_BUNDLE"
else
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/openbot-install.XXXXXX")"
  trap 'rm -rf "$TMP_DIR"' EXIT
  say "Downloading host bundle from $RELEASE_BASE…"
  curl -fsSL "$RELEASE_BASE/host.js" -o "$TMP_DIR/host.js" || die "Failed to download host.js"
  curl -fsSL "$RELEASE_BASE/SHA256SUMS.txt" -o "$TMP_DIR/SHA256SUMS.txt" || die "Failed to download SHA256SUMS.txt"
  expected="$(grep -E '[[:space:]]host\.js$' "$TMP_DIR/SHA256SUMS.txt" | head -n1 | awk '{print $1}')"
  [ -n "$expected" ] || die "No host.js entry in SHA256SUMS.txt"
  actual="$(FILE="$TMP_DIR/host.js" bun -e 'const fs=require("fs"),c=require("crypto");process.stdout.write(c.createHash("sha256").update(fs.readFileSync(process.env.FILE)).digest("hex"))')"
  [ "$expected" = "$actual" ] || die "host.js checksum mismatch (expected $expected, got $actual)"
  say "✓ Verified host.js SHA-256"
  cp "$TMP_DIR/host.js" "$HOST_BUNDLE.tmp"
fi
chmod 644 "$HOST_BUNDLE.tmp"
mv "$HOST_BUNDLE.tmp" "$HOST_BUNDLE"

# 3. Wrapper -----------------------------------------------------------------
if [ ! -d "$BIN_DIR" ]; then
  mkdir -p "$BIN_DIR" 2>/dev/null || die "Cannot create $BIN_DIR. Is \$PREFIX set correctly?"
fi

cat > "$WRAPPER.tmp" <<EOF
#!/bin/sh
# Openbot Mobile host wrapper (generated by install-host.sh)
exec bun "$HOST_BUNDLE" "\$@"
EOF
chmod 755 "$WRAPPER.tmp"
mv "$WRAPPER.tmp" "$WRAPPER"
say "✓ Installed wrapper $WRAPPER"
say "  Bundle: $HOST_BUNDLE"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) warn "$BIN_DIR is not in your PATH. Add it with: export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac

if ! command -v termux-wake-lock >/dev/null 2>&1; then
  say "• termux-wake-lock not found (optional; install termux-api to keep the host alive in the background)"
fi

say ""
say "Installed $(bun "$HOST_BUNDLE" --version 2>/dev/null || echo 'openbot-host')."

if [ "$START_AFTER" = "1" ]; then
  say ""
  exec "$WRAPPER" start
fi

say ""
say "Next steps:"
say "  openbot-host start     # start the host and print a pairing URI/QR code"
say "  openbot-host status    # check the host and OpenCode availability"
say "  openbot-host doctor    # diagnose environment problems"
say "  openbot-host pair      # show the pairing URI/QR code again"
