# Delivery roadmap

## 0. Foundation — started
- Android app shell and design system.
- Navigation and persistent agent profiles.
- Input policy and baseline tests.

## 1. Runtime discovery and bootstrap
- Detect Termux and guide installation.
- Bootstrap Debian PRoot and verify prerequisites.
- Persist runtime health and recoverable setup steps.

## 2. Process and terminal runtime
- Define process/session lifecycle contract.
- Launch approved CLI executables without shell interpolation.
- Implement PTY attach, resize, input, output, exit and reconnection.
- Implement terminal rendering, bounded scrollback and replay.
- Keep runtime supervision separate from Activity lifecycle.

## 3. Agents and providers
- Provider capabilities and authentication requirements.
- Secure credential storage backed by Android Keystore.
- Agent creation, configuration, launch, stop and restart.
- Provider-neutral session and conversation model.

## 4. Workspaces and context
- Workspace registry and user-selected folder access.
- Scoped file access and safe file operations.

## 5. Orchestration
- Durable task queue, retries and cancellation.
- Agent-to-agent messages and shared channels.
- Run history, logs and crash recovery.

## 6. Compatibility and release
- Device testing on Android 12+.
- Resource/performance testing on 8 GB RAM devices.
- Threat model, permission review, migration tests and release signing.
