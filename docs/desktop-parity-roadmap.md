# OpenBot Desktop-to-Android Feature Parity Roadmap

## Product contract

OpenBot Mobile is a native Android implementation of the OpenBot desktop experience. The Android phone is the execution device: terminal agents run locally inside Termux + Debian PRoot where supported. This is not a remote-control client for a Windows host, and it must not be reduced to a launcher for one CLI.

The desktop application is the behavioral reference. Mobile-specific adaptations are allowed where Android permissions, lifecycle, screen size, or platform APIs require them, but user-visible capabilities and data continuity must be preserved.

## Desktop capability inventory

The parity target is based on the upstream OpenBot desktop application and must be checked against the upstream source before each major implementation phase.

| Capability area | Required Android outcome | Current status |
|---|---|---|
| Agent creation and editing | Prompt-driven setup; editable name, role/instructions, avatar, provider, model and settings | Partial: basic local profiles only |
| Agent runtimes | Codex, Claude, Gemini, Grok, OpenCode, Cursor CLI, Cline and supported ACP agents where Android/ARM/runtime constraints permit | Partial: generic CLI handoff only |
| Provider abstraction | Native provider adapters, ACP, OpenAI-compatible endpoints, local Ollama/LM Studio discovery | Not implemented |
| Persistent agent sessions | Each agent retains its own process/session, conversation and context across app restarts | Not implemented |
| Workspaces | Isolated per-agent project directories, workspace switching and lifecycle | Not implemented |
| Conversations | Persistent threads, message history, streaming events, attachments and context state | Not implemented |
| Context management | Context usage display and provider-supported compaction | Not implemented |
| Task queues | FIFO queues with pause, resume, cancel, crash-safe recovery and per-agent scheduling | Not implemented |
| Agent collaboration | Agent-to-agent messages, handoffs, replies, reactions and file transfers | Not implemented |
| Shared channels | Shared task ownership, delegation, history, stop/resume/reassign/archive/restore | Not implemented |
| Embedded terminal | PTY-backed terminal in Compose with streaming output, input, resize, replay, attach/detach and cancellation | Engine and broker base added; Android transport/UI not connected |
| File system | Workspace file browser, upload/download, attachments and managed transfers | Not implemented |
| Embedded browser | Persistent browser surface with agent navigation, inspection and control | Not implemented |
| Workflows | Reusable multi-step workflows, triggers, agent steps and approval gates | Not implemented |
| Model/provider switching | Change provider/model without losing agent identity, workspace or conversation | Not implemented |
| Computer Use | Android-appropriate screen/context capture and accessible UI automation, behind explicit permissions and safety controls | Not implemented; desktop CUA cannot be assumed portable |
| Notifications and controls | Per-agent notifications, background execution policy, foreground service controls | Not implemented |
| Settings and diagnostics | Provider/runtime settings, security controls, privacy-safe diagnostics export | Partial |
| Local-first storage | Durable local data, encrypted secrets, backup/export and migration | Partial: profile/run SQLite only |
| Geometry / OpenBot visual language | Preserve the desktop OpenBot visual identity and mobile geometric agent models (square, triangle, circle, etc.) | Partial |

## Implementation phases

### Phase 0 — Baseline and parity governance

- Keep this inventory current; do not mark a capability complete until implementation and tests exist.
- Track Android-specific deviations and upstream behavior changes.
- Preserve the local-first execution model and zero-cost dependencies where practical.
- Verify licenses before importing upstream code or binaries.

### Phase 1 — Embedded PTY terminal (next implementation milestone)

1. Complete the broker lifecycle: install the bundled bridge into Termux's private home, start/stop it safely, persist its port and authentication material with restrictive permissions, detect stale processes, and recover after Android process death.
2. Implement a bounded, authenticated loopback TCP client for protocol v1. The client must validate the challenge/response, frame limits, JSON message types, session identifiers and base64 payloads.
3. Connect broker events to `com.google.vtfx.session.TerminalSession` using a non-blocking `HostConnection`; feed PTY output off the main thread.
4. Add a Compose terminal destination with session tabs, create/attach/detach, keyboard/IME input, resize, scrollback, search, copy/paste, exit status and explicit stop.
5. Persist session metadata, not terminal secrets or unbounded transcripts. Reattach to surviving sessions after app recreation.
6. Add unit tests for protocol framing, authentication, malformed input, backpressure, reconnect and lifecycle; add an on-device Termux/Debian smoke test.

Security constraints:
- Bind the broker only to 127.0.0.1.
- Never put authentication tokens in command-line arguments, logs, analytics or run history.
- Use cryptographically secure random tokens and constant-time MAC comparison.
- Enforce frame, output, scrollback, session and argument limits on both sides.
- Validate executable, arguments, working directory and session ID independently.
- Do not silently grant broad Android permissions or expose the broker on the LAN.

### Phase 2 — Workspace and file foundation

- Define workspace and project models, safe path resolution and per-agent workspace ownership.
- Implement a file tree, preview, text editing, attachments and managed file transfer.
- Add database migrations and durable storage for workspaces and files.
- Keep file access inside the selected workspace unless the user explicitly grants access.

### Phase 3 — Conversations and provider/session adapters

- Define a normalized agent event model (message, delta, tool call, approval, status, usage, error, completion).
- Implement provider adapters and ACP as independent modules.
- Prefer provider-native persistent sessions where available; persist conversation identity and restore/reconnect.
- Add model catalogue, authentication state, reasoning settings, provider switching and context monitoring.
- Support generic terminal-only agents as a fallback, not as the only execution mode.

### Phase 4 — Queue, orchestration and collaboration

- Add crash-safe FIFO queues, pause/resume/cancel and per-agent concurrency limits.
- Add agent-to-agent handoff, replies, reactions and managed file transfer.
- Add shared channels and explicit task ownership/delegation.
- Add reusable workflows with triggers, steps, retries and approval gates.

### Phase 5 — Browser, computer interaction and mobile adaptation

- Add a persistent embedded browser with a permissioned automation interface.
- Evaluate Android-native Computer Use separately from desktop `cua-driver`; do not assume Windows/macOS binaries or desktop accessibility APIs work on Android.
- Add Android-native notifications, foreground execution, battery/network policy and accessibility adaptations.
- Preserve mobile geometric agent representations and the desktop visual language.

### Phase 6 — Reliability, security and release parity

- Add backup/restore, schema migrations, diagnostics export and privacy controls.
- Add integration and instrumentation tests on real Android devices.
- Verify process recovery, offline behavior, storage pressure, long-running sessions and battery behavior.
- Publish a capability matrix with each APK; distinguish implemented, limited, and unavailable features.

## Definition of done

A desktop capability is complete on Android only when:
1. The Android implementation supports the same user outcome, or documents a justified platform-specific equivalent.
2. State survives app restarts according to the desktop behavior.
3. Errors, cancellation and recovery are implemented.
4. Automated tests cover the core behavior.
5. Security and permission boundaries are documented.
6. The feature is exposed in the Android UI and is not merely present as an unused backend class.

## Current repository baseline

- Native Kotlin/Jetpack Compose shell and basic agent profiles.
- Termux RUN_COMMAND integration and Debian PRoot bootstrap.
- Basic CLI handoff and execution history.
- Vendored vtfx terminal engine and a Python PTY broker protocol base.
- Missing: Android PTY transport, broker lifecycle integration and embedded terminal UI.
