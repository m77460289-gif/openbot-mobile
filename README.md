# OpenBot Mobile — independent Android implementation

The Android phone is the execution host. The intended local runtime is Termux + Debian PRoot. This is not a Windows remote-control client and does not require a Windows computer.

## Current implementation: 0.2.3

- Native Kotlin and Jetpack Compose Android app.
- Persian and English interface, with system-language following and an in-app language selector.
- One-time first-launch explanation for the Termux command permission.
- Local SQLite agent profiles.
- Termux package and RUN_COMMAND permission detection.
- Fixed Termux bridge connection test; terminal transcript footers are accepted after the unique success marker.
- Read-only detection of proot-distro and installed Debian container.
- Per-request IDs, bounded output and timeouts.
- Stable debug signing configuration for update-compatible APKs once the repository signing secret is configured.

Not implemented yet:

- User-confirmed automatic installation of proot-distro and Debian PRoot.
- Interactive PTY and full terminal rendering.
- Launch, stop and supervise arbitrary approved CLI tools.
- AI provider credentials, model connections, workspaces, durable queue and agent messaging.

## Termux setup

Open Settings → Local runtime. The first-launch notice explains why the Termux permission is required. Follow the on-screen steps, grant the Android permission, then test the bridge. Termux 0.109 or newer is required for command result callbacks.

## Stable APK signing and updates

Every distributed APK must be signed with the same persistent key. GitHub Actions uses repository secret OPENBOT_DEBUG_SIGNING_BUNDLE. Without that secret, CI can test and build, but it will not publish an APK or GitHub Release. Follow docs/signing-and-updates.md once to configure it. Never commit a keystore or signing bundle.

## Build

- JDK 17 or newer.
- Android SDK Platform 37.1 and Build Tools 36.0.0.

Run:

    ./gradlew testDebugUnitTest
    ./gradlew assembleDebug

The debug APK is written to app/build/outputs/apk/debug/app-debug.apk.
