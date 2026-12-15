# Architecture baseline

## Product boundary

The Android device is the execution host. The app owns the user experience, local metadata, workspace registry, agent orchestration and runtime lifecycle. Termux/Debian is an implementation detail behind a runtime boundary; UI and domain logic must not shell out directly.

## Layers

- core/model: platform-independent domain models and validation policies.
- data/local: local persistence. SQLite access is parameterized and isolated from UI code.
- data/repository: repository implementations and background IO dispatch.
- feature/shell: presentation state, navigation and Compose screens.
- platform/runtime/termux: package discovery, explicit permission checks, fixed RUN_COMMAND invocation and result delivery.
- platform/runtime/debian (planned): PRoot bootstrap, Debian health checks and lifecycle management.
- feature/workspaces, feature/sessions, feature/queue, feature/messaging (planned): independent feature modules/packages.

## Runtime boundary

The first Termux bridge milestone uses the official com.termux.RUN_COMMAND service. The app sends a fixed, read-only smoke-test command through the app-shell runner and receives bounded output through a one-shot mutable PendingIntent targeting a non-exported receiver. User-provided command text is not accepted by this smoke-test path.

The bridge requires both the Android com.termux.permission.RUN_COMMAND permission and Termux's allow-external-apps = true setting. Termux 0.109 or newer is required for result callbacks. The smoke test verifies only that the Termux command channel works; it does not claim that Debian or any agent CLI is installed.

## Invariants

1. A profile is configuration only; it never means the CLI is installed, authenticated or running.
2. The Android UI must not build shell command strings from user input.
3. Custom executable names are restricted to a conservative character set.
4. Runtime state must be reported from the runtime supervisor, never inferred from a saved profile.
5. Provider credentials must use Android Keystore-backed encryption; they must not be stored as plaintext in SQLite or logs.
6. Workspace access must be scoped and explicit.
7. Runtime commands must use argument arrays and explicit allowlists; never concatenate untrusted input into shell scripts.
8. External Termux execution must be opt-in and visibly permission-gated.

## Initial data flow

Compose UI -> OpenbotViewModel -> AgentProfilesRepository -> AgentProfileDatabase. Database work runs on Dispatchers.IO; UI observes immutable state through StateFlow.

Termux settings UI -> OpenbotViewModel -> TermuxRuntimeGateway -> explicit Termux RUN_COMMAND service -> one-shot result receiver -> StateFlow. The gateway remains separate from the Activity and Compose UI.

## Next architecture decision

Build a runtime installer and supervisor contract for Debian PRoot, then introduce process/session lifecycle and a PTY transport. Preserve the Termux bridge as the only Android-to-Termux boundary.
