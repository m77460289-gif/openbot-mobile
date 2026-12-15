# Architecture baseline

## Product boundary

The Android device is the execution host. OpenBot owns the user experience, local profile/run metadata, workspace registry, orchestration and runtime lifecycle. Termux/Debian is an implementation detail behind a runtime boundary; Compose UI and domain logic never execute shell commands directly.

## Layers

- `core/model`: platform-independent agent/run models and CLI launch validation.
- `data/local`: SQLite profile and run-history databases.
- `data/repository`: repository implementations and IO dispatch.
- `feature/shell`: presentation state, navigation and Compose screens.
- `platform/runtime/termux`: package discovery, setup-state policy, explicit permission checks, fixed RUN_COMMAND invocation and result delivery.
- `platform/runtime/debian`: future extraction target for the Debian installer and health checks.
- `feature/workspaces`, `feature/sessions`, `feature/queue`, `feature/messaging`: subsequent feature boundaries.

## Persistent setup state

`TermuxRuntimePreferences` stores only local setup metadata in private app preferences:

- the Termux package `lastUpdateTime` last verified by the bridge;
- timestamps for the last bridge attempt and successful verification;
- the Debian state and the Termux package update time against which it was inspected;
- whether the user deferred Termux or Debian setup.

A successful bridge verification is reused for up to 24 hours, unless the Termux package changes or the user retries manually. Debian status is rechecked at most once every 24 hours. A saved `INSTALLING` state uses a short recovery interval so the app can detect a still-running install after process recreation. Transient checks are not restored as completed states.

## Runtime boundary

The Android app uses the official `com.termux.RUN_COMMAND` service. Fixed read-only commands run through the app-shell runner and return bounded results through a one-shot PendingIntent to a non-exported receiver.

The first CLI execution milestone uses a foreground Termux terminal session. The app passes the Termux terminal-session runner, requests a new/open session, and attaches a one-shot result PendingIntent. Termux owns the interactive terminal UI and returns its session transcript and exit result when the session ends. OpenBot stores run metadata and the exit result, not the terminal transcript.

CLI launches use an executable allowlist policy, a fixed shell wrapper, a validated working directory and a separate string array for arguments. User-supplied executable names and arguments are never concatenated into shell source.

The bridge requires the Android `com.termux.permission.RUN_COMMAND` permission and Termux's `allow-external-apps = true` property. Foreground terminal sessions may also require Termux's optional **Display over other apps** permission on Android 10 and newer.

## Invariants

1. A profile is configuration only; it never means the CLI is installed, authenticated or running.
2. Runtime state comes from current Termux results plus version-scoped persisted verification, never from a saved profile.
3. The UI never concatenates user-controlled text into a shell command.
4. Executable names, working directories, argument count and argument length are validated.
5. Provider credentials must use Android Keystore-backed encryption; they must not be stored in plaintext SQLite or logs.
6. Workspace access must be scoped and explicit.
7. The result receiver is non-exported; request IDs reject stale responses.
8. Terminal transcripts are not written to execution-history storage.
9. External Termux execution is permission-gated and requires an explicit user action to start a CLI profile.

## Data flow

Compose UI → OpenbotViewModel → AgentProfilesRepository / AgentRunsRepository → local SQLite.

Runtime lifecycle: Compose lifecycle resume → OpenbotViewModel → TermuxRuntimeGateway → setup preferences → RUN_COMMAND service → one-shot receiver → StateFlow.

CLI run: agent profile → CliLaunchPolicy → foreground Termux terminal session → one-shot receiver → AgentRunDatabase → execution-history UI.

## Next architecture decision

Replace the external Termux terminal handoff with an embedded PTY transport owned by a persistent runtime supervisor. That phase must define attach, resize, input/output, exit, bounded scrollback, cancellation and reconnection before the UI claims to be a built-in terminal.
