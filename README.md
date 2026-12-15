# Openbot Mobile — independent Android implementation

This repository starts a new Android application from an empty project. It does not reuse the previous prototype, the original desktop application's source code, or its assets.

## Product direction

The Android phone is the host. The intended execution environment is local Termux + Debian PRoot, with support for terminal-based agent tools. This is not a Windows remote-control client and does not require a Windows computer.

The application is being developed as a native Android workspace with these planned capabilities:

- Agent profiles and provider configuration.
- Local workspaces and project context.
- Agent sessions, conversations and persistent history.
- Task queue, execution lifecycle, logs and cancellation.
- Agent-to-agent messaging and shared channels.
- A local runtime installer and supervisor for Termux/Debian.
- A terminal surface connected to real local processes.

## Current implementation: foundation 0.1.0

Implemented:

- Native single-activity Android app using Kotlin and Jetpack Compose.
- Dashboard shell and navigation for Home, Agents, Workspaces, Queue and Settings.
- Persistent agent profile storage in local SQLite.
- Built-in profile definitions for OpenCode, Codex CLI, Claude Code and Gemini CLI, plus a custom executable name.
- Input validation that rejects shell metacharacters in custom executable names.
- Unit tests for agent-profile validation.
- Explicit UI status showing that a saved profile is not the same as an installed or running process.

Not implemented yet:

- Termux detection/installation and Debian PRoot bootstrap.
- Process execution, PTY, terminal rendering or background runtime supervision.
- AI provider credentials, model connections or network requests.
- Real workspace file access, session persistence, queues or agent messaging.

## Build

Requirements:

- JDK 17 or newer.
- Android SDK Platform 36 and Build Tools 36.0.0.
- Network access to Google Maven, Maven Central and the Gradle distribution host on the first build.

The official Gradle Wrapper is included and pins Gradle 9.6.0 with distribution checksum verification. Run:

```bash
./gradlew testDebugUnitTest
./gradlew assembleDebug
```

The debug APK is produced at:

`app/build/outputs/apk/debug/app-debug.apk`

GitHub Actions runs unit tests and assembles the debug APK on pushes, pull requests and manual workflow dispatches. The APK is retained as a workflow artifact for seven days.

## Package

`run.openbot.mobile`
