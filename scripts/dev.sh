#!/bin/sh
# Re-exec under bash when started by a POSIX sh (this script uses bash features).
if [ -z "${BASH_VERSION:-}" ]; then exec bash "$0" "$@"; fi
# Openbot Mobile — development helper.
#
# Usage:
#   ./scripts/dev.sh [host|mobile|all|test|typecheck]
#
#   host       Run the host in the foreground (default). Ctrl+C stops it.
#   mobile     Start the Expo / Metro dev server for the mobile app.
#   all        Start the host in the background (via `openbot-host start` style daemon)
#              and run the Expo dev server in the foreground.
#   test       Run host tests.
#   typecheck  Typecheck host and mobile.
#
# Environment:
#   OPENBOT_MOBILE_DATA, OPENBOT_MOBILE_WORKSPACES, OPENBOT_MOBILE_PORT, OPENBOT_LOG_LEVEL
#   are passed through to the host.

set -euo pipefail

MODE="${1:-host}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_DIR"

if ! command -v bun >/dev/null 2>&1; then
  echo "Error: Bun is required. Install it with: curl -fsSL https://bun.sh/install | bash" >&2
  exit 1
fi

if [ ! -d "$REPO_DIR/node_modules" ]; then
  echo "Installing workspace dependencies with bun install…"
  bun install
fi

case "$MODE" in
  host)
    exec bun run apps/host/src/cli.ts serve
    ;;
  mobile)
    exec bun run --cwd apps/mobile start
    ;;
  all)
    echo "Starting host in the background…"
    bun run apps/host/src/cli.ts start
    echo ""
    echo "Starting Expo dev server (Ctrl+C stops it; host keeps running, stop with: bun run apps/host/src/cli.ts stop)…"
    exec bun run --cwd apps/mobile start
    ;;
  test)
    exec bun test apps/host/test
    ;;
  typecheck)
    bun run host:typecheck
    exec bun run mobile:typecheck
    ;;
  -h|--help)
    sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'
    ;;
  *)
    echo "Unknown mode: $MODE" >&2
    echo "Usage: ./scripts/dev.sh [host|mobile|all|test|typecheck]" >&2
    exit 2
    ;;
esac
