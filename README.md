# OpenBot Mobile — independent Android implementation

The Android phone is the execution host. The intended local runtime is Termux + Debian PRoot. This is not a Windows remote-control client and does not require a Windows computer.

## Current implementation: 0.2.4

- Native Kotlin and Jetpack Compose Android app.
- Persian and English interface, with system-language following and an in-app language dropdown.
- One-time first-launch explanation for the Termux command permission.
- Local SQLite agent profiles.
- Termux package and RUN_COMMAND permission detection.
- Fixed Termux bridge connection test; terminal transcript footers are accepted after the unique success marker.
- Read-only detection of proot-distro and registered Debian containers.
- Read-only Debian startup verification, including OS release and CPU architecture.
- Per-request IDs, bounded output and timeouts.
- Stable debug signing configuration for update-compatible APKs.

Not implemented yet:

- User-confirmed automatic installation of proot-distro and Debian when missing.
- Interactive PTY and full terminal rendering.
- Launch, stop and supervise arbitrary approved CLI tools.
- AI provider credentials, model connections, workspaces, durable queue and agent messaging.

## Termux and Debian setup

Open Settings → Local runtime. The first-launch notice explains why the Termux permission is required. After granting the permission, test the bridge, inspect Debian and verify its startup. The Debian startup check is read-only and does not install or modify packages.

## Stable APK signing and updates

Every distributed APK is signed with the same persistent key using the repository secret OPENBOT_DEBUG_SIGNING_BUNDLE. Without that secret, CI can test and build, but it will not publish an APK or GitHub Release. Follow docs/signing-and-updates.md once to configure it. Never commit a keystore or signing bundle.

## Build

- JDK 17 or newer.
- Android SDK Platform 37.1 and Build Tools 36.0.0.

Run:

    ./gradlew testDebugUnitTest
    ./gradlew assembleDebug

The debug APK is written to app/build/outputs/apk/debug/app-debug.apk.
