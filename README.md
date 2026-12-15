# OpenBot Mobile — Android-native local AI workspace

The Android phone is the execution host. OpenBot uses Termux and Debian PRoot for terminal-based tools. It is not a Windows remote-control client and does not require a separate host computer.

## Current implementation: 0.2.6

- Native Kotlin and Jetpack Compose UI with Persian and English localization.
- Redesigned dashboard, runtime status cards, agent cards and execution-history screen.
- Local agent profiles and SQLite execution history.
- Termux detection, official download entry, RUN_COMMAND permission guidance and connection verification.
- Persistent setup state: Termux verification and Debian status are saved locally and restored on launch.
- Automatic, silent runtime checks: connection health is re-verified at most once every 24 hours; Debian is checked once every 24 hours, with a shorter recovery check while an interrupted installation is pending.
- Deferrable Termux and Debian setup steps. Choosing **Not now** is saved locally; the step can be resumed from Settings.
- User-confirmed Debian bootstrap: update Termux package indexes, install proot-distro, install Debian and verify the container shell, OS release and CPU architecture.
- Interrupted-install recovery: an in-progress installation marker is persisted; before another install is offered, the app checks whether the Termux installation process is still running.
- First CLI execution milestone: a saved agent profile can open a new Debian terminal session in Termux using a fixed command wrapper and separate argument array.
- Execution history distinguishes the handoff to Termux from the eventual exit result. The OpenBot launch button is released as soon as Termux accepts the session request; terminal transcripts and credentials are not stored in the run-history database.
- Stable debug APK signing with CI certificate fingerprint verification before upload and release.

## Important runtime boundary

The first CLI execution milestone opens the Termux terminal as a separate Android activity. Interactive keyboard input and the terminal display stay in Termux. OpenBot tracks the run and receives its exit result when that terminal session ends. An embedded PTY terminal inside the OpenBot UI, live terminal streaming, session reattachment and in-app process cancellation are not implemented yet.

A saved agent profile is only configuration. It does not prove that the CLI has been installed, authenticated or configured inside Debian. If a CLI executable is missing, the first execution will fail and the result will appear in execution history.

## First-time setup

1. Install Termux from one official source: GitHub Releases or F-Droid. Do not switch sources for updates because their signing certificates differ.
2. Open Termux once and allow its initial bootstrap to finish.
3. In OpenBot → Settings, follow the instructions for `allow-external-apps = true` and grant the Android `RUN_COMMAND` permission.
4. Return to OpenBot. The Termux bridge is verified automatically; the app remembers the result on this device.
5. OpenBot checks for `proot-distro` and Debian. If Debian is missing, choose **Install Debian environment** and confirm the operation.
6. The app verifies Debian startup. The status is saved locally and is restored on subsequent launches.

Setup can be deferred with **Not now**. The choice is saved; it is not shown as a repeated blocking dialog. Reopen Settings and select **Continue setup** when ready.

## Run a CLI agent

1. Create an agent profile with the executable name installed inside Debian (for example, `opencode`).
2. Wait until the local runtime status is ready.
3. Select **Run in Debian terminal** on that profile.
4. Termux opens a new interactive terminal session. OpenCode waits at its normal prompt for your instruction. Work in that terminal; when the command ends, its final status and exit code appear in OpenBot → Runs.

The app deliberately does not construct shell commands from a profile's executable string or argument text. The executable name and working directory are validated, and user arguments are passed as separate process arguments. Interactive output remains in Termux and is not written to the execution-history database.

## Google Play Protect

A sideloaded APK may display **App scan recommended** if Play Protect has not seen the app before. This is a system security prompt, not a malware verdict. Choose **Scan app** and review Google's result. OpenBot cannot bypass or suppress this Android security check. Stable signing prevents accidental update-key changes, but does not guarantee that Play Protect recognizes a sideloaded APK.

## Stable APK signing and updates

CI signs each debug APK with the same persistent key and compares the APK certificate SHA-256 fingerprint with the repository keystore before publishing. Never commit or share the private signing bundle. The APK is a pre-release debug build, not a production Play Store release.

## Build

- JDK 17 or newer.
- Android SDK Platform 37.1 and Build Tools 36.0.0.

Run:

    ./gradlew testDebugUnitTest
    ./gradlew assembleDebug

The debug APK is written to `app/build/outputs/apk/debug/app-debug.apk`.
