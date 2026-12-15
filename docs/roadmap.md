# Delivery roadmap

## 0. Foundation — complete
- Native Android app shell and navigation.
- Local SQLite agent profiles.
- Persian and English localization.
- Unit tests and GitHub Actions build/release pipeline.
- Stable debug APK signing and certificate verification in CI.

## 1. Termux bridge — implemented
- Detect Termux and RUN_COMMAND permission.
- Explain and gate `allow-external-apps`.
- Fixed bridge smoke test with request IDs, bounded output and timeouts.
- Official Termux download entry when missing.
- Persist bridge verification by Termux package update time.
- Silent bridge health verification on first setup, after Termux update and at a 24-hour interval.
- Saved setup deferrals instead of repeated blocking prompts.

## 2. Debian environment — implemented
- Read-only proot-distro and Debian detection.
- User-confirmed installation of proot-distro and Debian.
- Bounded installation timeout and explicit completion-marker validation.
- Persist installation state and inspect a potentially active install after process recreation.
- Automatic Debian startup verification and saved status.
- Periodic recheck without prompting on every app entry.

## 3. CLI execution — first milestone implemented
- Validate executable, arguments and working directory.
- Launch the selected CLI in a new foreground Termux terminal session.
- Receive terminal-session exit results through a one-shot PendingIntent.
- Store run metadata, status and exit code in local SQLite.
- Execution history screen.
- Interactive keyboard and terminal output remain in Termux; OpenBot does not yet embed a PTY.

## 4. Embedded terminal and runtime supervision — next
- PTY attach, resize, input/output and exit.
- Terminal rendering, bounded scrollback and replay.
- Persistent process/session supervisor separate from Activity lifecycle.
- In-app cancellation and session reattachment.
- Secure lifecycle behavior when Android kills or recreates the app.

## 5. Agents and providers
- Detect and install supported CLI tools through explicit install plans.
- Provider capabilities and authentication requirements.
- Android Keystore-backed credential storage.
- Agent launch, stop, restart and persistent sessions.

## 6. Workspaces and orchestration
- User-selected folder access and safe file operations.
- Durable task queue, retries, cancellation and run history.
- Agent-to-agent messages and shared channels.

## 7. Compatibility and release
- Android 12+ device tests.
- Resource/performance testing on 8 GB RAM devices.
- Threat model, permissions review, migration tests and production release signing.
