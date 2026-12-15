# Delivery roadmap

## 0. Foundation — complete
- Native Android app shell and navigation.
- Local SQLite agent profiles.
- Persian and English localization.
- Unit tests and GitHub Actions build/release pipeline.
- Stable APK signing configured and certificate verification in CI.

## 1. Termux bridge — implemented
- Detect Termux and RUN_COMMAND permission.
- Explain and gate the allow-external-apps setting.
- Fixed read-only bridge test with request IDs, transcript-safe marker validation and timeouts.
- Official Termux download entry when missing.
- Reorganized dashboard and runtime settings.

## 2. Debian environment — bootstrap and verification implemented
- Read-only proot-distro and Debian detection.
- User-confirmed installation of proot-distro and Debian.
- Bounded installation timeout and explicit completion-marker validation.
- Debian startup verification using OS release and CPU architecture.

## 3. Process and terminal runtime — next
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
