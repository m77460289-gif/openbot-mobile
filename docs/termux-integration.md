# Termux, Debian and CLI execution

## Termux requirements

OpenBot uses the official Termux RUN_COMMAND service. Required configuration:

- Use a Termux release that supports RUN_COMMAND result callbacks (Termux 0.109 or newer).
- Grant `com.termux.permission.RUN_COMMAND` to OpenBot.
- Set `allow-external-apps = true` in `~/.termux/termux.properties`.

OpenBot does not require root access.

Install Termux from one official distribution channel only:
- GitHub Releases: https://github.com/termux/termux-app/releases
- F-Droid: https://f-droid.org/packages/com.termux/

Do not switch between the GitHub and F-Droid builds for upgrades because their app-signing certificates differ.

For foreground Terminal Sessions on Android 10 and newer, Android may block Termux from opening its terminal activity while it runs in the background. Termux documents **Display over other apps** as an optional permission that can allow this handoff. If the terminal does not open, grant this permission to Termux or open the Termux notification to switch to the session.

## First-time bridge setup

1. Install and open Termux.
2. Run:

       mkdir -p ~/.termux
       nano ~/.termux/termux.properties

3. Add or update:

       allow-external-apps = true

4. Save the file and fully restart Termux.
5. In Android Settings → Apps → OpenBot Mobile → Permissions → Additional permissions, grant **Run commands in Termux environment**.
6. Return to OpenBot. It automatically verifies the bridge; there is no recurring manual test prompt.

OpenBot records the last successful verification against the Termux package update time. It silently rechecks after a Termux update and once per 24-hour health window. A failed check is remembered to prevent retry loops; Settings offers a manual retry.

## Debian status and installation

The status check is read-only. It checks whether `proot-distro` is available and whether the Debian container is registered:

       proot-distro list -q

When Debian is absent, OpenBot offers a confirmation dialog. After confirmation, it runs fixed commands:

       pkg update -y
       pkg install -y proot-distro
       proot-distro install debian

It then starts the installed container and reads `/etc/os-release` and `uname -m`. No user-provided shell text or Agent profile values are interpolated into the installation command.

The Debian installation downloads a root filesystem and can take several minutes or consume significant network data. Use Wi-Fi where possible. The operation has a 30-minute timeout. The app shows success only when the command returns exit code zero and the unique completion marker. A UI spinner or partial output never counts as installation success.

The app saves the `INSTALLING` state before starting the operation. If OpenBot is recreated while the Termux command is still running, it does not immediately expose another install button. It performs a recovery status check after a short interval and inspects whether the Termux install process is still active. Do not uninstall Termux or clear its data while installation is running.

A setup step can be deferred with **Not now**. The choice is stored locally and is not shown as a repeated blocking dialog. Reopen Settings and choose **Continue setup** to resume.

## Debian startup verification

The read-only startup check runs:

       proot-distro login debian -- /bin/sh -c '<diagnostic>'

It reads the OS release and CPU architecture. A successful result confirms that the installed Debian root filesystem starts and can execute a shell command. It does not prove that a user-selected agent CLI is installed.

Debian status is stored for the current Termux package version and rechecked at most once per 24-hour health window. An active or interrupted install uses a shorter recovery check interval.

## CLI terminal sessions

For the first CLI execution milestone, OpenBot validates the profile's executable name and working directory, then calls Termux RUN_COMMAND with:

- command path: `$PREFIX/bin/proot-distro`;
- argument array: `login debian -- /bin/sh -c <fixed-wrapper> <working-directory> <executable> <arguments...>`;
- runner: `terminal-session`;
- background: `false`;
- session action: `0` (switch to the new session and open Termux).

The fixed wrapper changes to the validated working directory and executes the executable through positional arguments. Profile values are not interpolated into shell source.

The user's keyboard input and live terminal output stay in Termux. Termux returns the session transcript and exit code only when the foreground session finishes. OpenBot marks the run as handed off and releases its launch button immediately after the service accepts the request; it does not hold the global runtime command lock for the lifetime of an interactive session. When the session ends, the receiver updates the run to succeeded or failed. OpenBot stores only run metadata, status, exit code and a bounded error message; it does not store the terminal transcript or provider credentials. An embedded OpenBot PTY, live terminal streaming, reattachment and in-app process cancellation are future work.

## Google Play Protect: App scan recommended

Google Play Protect may show **App scan recommended** for an APK installed outside Google Play when it has not seen the application before. This prompt asks for an unknown application to be scanned; it does not say that the application was identified as malware. Select **Scan app** and wait for the result. The app cannot suppress or bypass this Android system security prompt.

Stable signing is checked in CI by comparing the APK certificate SHA-256 fingerprint with the repository keystore. That prevents accidental signer changes, but does not itself register a sideloaded app with Google Play Protect.

## Security boundaries

- Installer and runtime bootstrap commands are fixed constants.
- Agent executable names and working directories are validated.
- User arguments are passed as separate process arguments, not concatenated into shell source.
- The result receiver is non-exported and request IDs reject stale responses.
- Output and error details are bounded.
- Debian installation requires explicit confirmation.
- Terminal transcripts are not written to execution-history storage.

Official documentation:
- Termux RUN_COMMAND: https://github.com/termux/termux-app/wiki/RUN_COMMAND-Intent
- Termux installation: https://github.com/termux/termux-app
- PRoot-Distro: https://github.com/termux/proot-distro
- Google Play Protect developer guidance: https://developers.google.com/android/play-protect/warning-dev-guidance
