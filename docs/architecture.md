# Architecture baseline

## Product boundary
The Android device is the execution host. The app owns the user experience, local metadata, workspace registry, agent orchestration and runtime lifecycle. Termux/Debian is an implementation detail behind a runtime boundary; UI and domain logic must not shell out directly.

## Layers
- core/model: platform-independent domain models and validation policies.
- data/local: local persistence. SQLite access is parameterized and isolated from UI code.
- data/repository: repository implementations and background IO dispatch.
- feature/shell: presentation state, navigation and Compose screens.
- platform/runtime (planned): interfaces and implementations for Termux, Debian PRoot, process supervision and PTY transport.
- feature/workspaces, feature/sessions, feature/queue, feature/messaging (planned): independent feature modules/packages.

## Invariants
1. A profile is configuration only; it never means the CLI is installed, authenticated or running.
2. The Android UI must not build shell command strings from user input.
3. Custom executable names are restricted to a conservative character set.
4. Runtime state must be reported from the runtime supervisor, never inferred from a saved profile.
5. Provider credentials must use Android Keystore-backed encryption; they must not be stored as plaintext in SQLite or logs.
6. Workspace access must be scoped and explicit.

## Initial data flow
Compose UI -> OpenbotViewModel -> AgentProfilesRepository -> AgentProfileDatabase. Database work runs on Dispatchers.IO; UI observes immutable state through StateFlow.

## Next architecture decision
Define a LocalRuntimeGateway contract for runtime discovery, installation state, process sessions, PTY attachment, process exit and bounded output replay. The Termux bridge must authenticate local IPC and validate all request fields.
