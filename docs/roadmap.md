# Delivery roadmap

## 0. Foundation — complete for initial baseline
- Android app shell and design system.
- Navigation and persistent agent profiles.
- Input policy and baseline tests.
- Green CI build and automated debug APK pre-release publication.

## 1. Termux discovery and command bridge — first milestone implemented
- Detect the Termux package.
- Detect and explain the RUN_COMMAND permission.
- Document and guide the allow-external-apps opt-in.
- Execute a fixed read-only smoke-test command and validate the returned result.

Remaining:
- Verify bridge operation on physical Android devices and supported Termux distributions.
- Add actionable diagnostics for missing/outdated Termux versions and denied permissions.

## 2. Debian PRoot bootstrap — next
- Detect Debian installation state without assuming it exists.
- Build a recoverable bootstrap state machine with explicit progress and logs.
- Install Debian PRoot through Termux package tooling only after user approval.
- Verify Debian entrypoint and architecture compatibility.

## 3. Process and terminal runtime
- Define process/session lifecycle contract.
- Launch approved CLI executables without shell interpolation.
- Implement PTY attach, resize, input, output, exit and reconnection.
- Implement terminal rendering, bounded scrollback and replay.
- Keep runtime supervision separate from Activity lifecycle.

## 4. Agents and providers
- Provider capabilities and authentication requirements.
- Secure credential storage backed by Android Keystore.
- Agent creation, configuration, launch, stop and restart.
- Provider-neutral session and conversation model.

## 5. Workspaces and context
- Workspace registry and user-selected folder access.
- Scoped file access and safe file operations.

## 6. Orchestration
- Durable task queue, retries and cancellation.
- Agent-to-agent messages and shared channels.
- Run history, logs and crash recovery.

## 7. Compatibility and release
- Device testing on Android 12+.
- Resource/performance testing on 8 GB RAM devices.
- Threat model, permission review, migration tests and release signing.
