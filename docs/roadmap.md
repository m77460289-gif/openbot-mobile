# Delivery roadmap

## 0. Foundation — complete
- Android app shell and design system.
- Navigation and persistent agent profiles.
- Input validation and unit tests.
- Green CI baseline and automated GitHub pre-release workflow.

## 1. Termux bridge — implemented, device verification in progress
- Detect Termux and RUN_COMMAND permission.
- Explain and gate the allow-external-apps setting.
- Fixed read-only command bridge with result IDs, transcript-safe marker validation and timeouts.
- One-time permission onboarding.
- Persian and English language support.
- Read-only proot-distro and Debian installation inspection.

## 2. Debian PRoot bootstrap — next
- User-confirmed installation of proot-distro and Debian.
- Progress, bounded logs, cancellation and recoverable failure states.
- Verify Debian entry point, architecture and package manager.
- Never run installation or package upgrades silently.

## 3. Process and terminal runtime
- Process/session lifecycle contract.
- Launch allowlisted CLI executables without shell interpolation.
- PTY attach, resize, input, output, exit and reconnection.
- Terminal rendering, bounded scrollback and replay.
- Runtime supervision separate from Activity lifecycle.

## 4. Agents and providers
- Provider capabilities and authentication requirements.
- Android Keystore-backed credential storage.
- Agent launch, stop, restart and persistent sessions.

## 5. Workspaces and orchestration
- User-selected folder access and safe file operations.
- Durable task queue, retries, cancellation and run history.
- Agent-to-agent messages and shared channels.

## 6. Compatibility and release
- Android 12+ device tests.
- Resource/performance testing on 8 GB RAM devices.
- Threat model, permissions review, migration tests and production release signing.
