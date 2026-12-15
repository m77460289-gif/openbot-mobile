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

## Current implementation: foundation 0.2.2

Implemented:

- Native single-activity Android app using Kotlin and Jetpack Compose.
- Dashboard shell and navigation for Home, Agents, Workspaces, Queue and Settings.
- Persistent agent profile storage in local SQLite.
- Built-in profile definitions for OpenCode, Codex CLI, Claude Code and Gemini CLI, plus a custom executable name.
- Input validation that rejects shell metacharacters in custom executable names.
- Unit tests for agent-profile validation and Termux connection-result validation.
- Termux package discovery and RUN_COMMAND permission status.
- A fixed, read-only Termux bridge smoke test using the official RUN_COMMAND intent.
- Connection timeout and bounded result display.
- A persistent debug signing configuration for consistent APK updates after the one-time signing secret is configured.

Not implemented yet:

- Automatic Termux installation or Debian PRoot bootstrap.
- Process execution for user-selected CLI tools, interactive PTY, terminal rendering or persistent runtime supervision.
- AI provider credentials, model connections or network requests.
- Real workspace file access, session persistence, queues or agent messaging.

## Termux bridge setup

Open Settings → Local runtime in the app. The screen explains the required Termux property and Android permission, then provides a fixed connection test. Termux 0.109 or newer is required for result callbacks. See docs/termux-integration.md for the security model and setup details.

## Stable APK signing and updates

GitHub Actions must use the repository secret OPENBOT_DEBUG_SIGNING_BUNDLE to sign every distributed debug APK with the same private key. Without that secret, tests/builds may run, but no APK artifact or GitHub Release is published. Follow docs/signing-and-updates.md once to configure it. Never commit a keystore or signing bundle to this public repository.

## Build

Requirements:

- JDK 17 or newer.
- Android SDK Platform 37.1 and Build Tools 36.0.0.
- Network access to Google Maven, Maven Central and the Gradle distribution host on the first build.

The official Gradle Wrapper is included and pins Gradle 9.6.0 with distribution checksum verification. Run the following from the repository root:

    ./gradlew testDebugUnitTest
    ./gradlew assembleDebug

The debug APK is produced at app/build/outputs/apk/debug/app-debug.apk.

GitHub Actions runs unit tests and assembles the debug APK on pushes, pull requests and manual workflow dispatches. Successful pushes to main are published as GitHub pre-releases only when the stable signing secret is configured.

## Package

run.openbot.mobile
