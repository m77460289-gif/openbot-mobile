# OpenBot Mobile — independent Android implementation

The Android phone is the execution host. The intended local runtime is Termux + Debian PRoot. This is not a Windows remote-control client and does not require a Windows computer.

## Current implementation: 0.2.5

- Native Kotlin and Jetpack Compose Android app with Persian and English UI.
- Updated dashboard with local-runtime overview and direct setup entry.
- Organized settings cards and a language dropdown (System, فارسی, English).
- Official Termux download entry when Termux is not installed.
- Termux package and RUN_COMMAND permission detection.
- Fixed Termux bridge connection test with transcript-safe result validation.
- Read-only detection of proot-distro and Debian.
- User-confirmed Debian bootstrap: update Termux package indexes, install proot-distro, install Debian, and verify the container shell, OS release and CPU architecture.
- 30-minute bounded install timeout; installation completion is never inferred from a UI spinner.
- Stable debug signing using OPENBOT_DEBUG_SIGNING_BUNDLE, with CI certificate fingerprint verification before publishing.
- Local SQLite agent profiles.

Not implemented yet:

- Interactive PTY and full terminal rendering.
- Launch, stop and supervise arbitrary approved CLI tools.
- AI provider credentials, model connections, real workspaces, durable queue and agent messaging.
- In-app cancellation of an active Termux package installation.

## First-time setup

1. Install Termux from one official source: GitHub Releases or F-Droid. Do not switch sources for updates; their signing keys differ.
2. Open Termux once.
3. In OpenBot → Settings, follow the RUN_COMMAND setup instructions and test the bridge.
4. Select **Check Debian status**. If Debian is missing, OpenBot shows a Debian installation button.
5. Confirm installation. OpenBot updates Termux package indexes, installs proot-distro, downloads the Debian root filesystem and verifies Debian startup.
6. Verify Debian startup before configuring CLI tools.

## Google Play Protect

A sideloaded APK may display **App scan recommended** when Play Protect has not seen the application before. This is a Google security prompt, not a malware verdict. Select **Scan app** and wait for Google's result. An app cannot legitimately remove or suppress this system security check. Stable signing reduces update incompatibility, but does not register a sideloaded app with Google Play Protect or guarantee that the prompt will disappear.

## Stable APK signing and updates

Every distributed APK is signed with the same persistent key. CI checks the APK certificate SHA-256 against the repository keystore before upload or release. Never commit or share the private signing bundle. With the same signing key, Android can apply subsequent updates without removing the app.

## Build

- JDK 17 or newer.
- Android SDK Platform 37.1 and Build Tools 36.0.0.

Run:

    ./gradlew testDebugUnitTest
    ./gradlew assembleDebug

The debug APK is written to app/build/outputs/apk/debug/app-debug.apk.
