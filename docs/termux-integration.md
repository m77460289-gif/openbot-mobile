# Termux and Debian runtime

## Termux requirements

OpenBot uses the official Termux RUN_COMMAND service. Required configuration:

- Use a current Termux release with RUN_COMMAND result callbacks.
- Grant `com.termux.permission.RUN_COMMAND` to OpenBot.
- Set `allow-external-apps = true` in `~/.termux/termux.properties`.

OpenBot does not require root access.

Install Termux from one official distribution channel only:
- GitHub Releases: https://github.com/termux/termux-app/releases
- F-Droid: https://f-droid.org/packages/com.termux/

Do not switch between the GitHub and F-Droid builds for upgrades because their app-signing certificates differ.

## First-time bridge setup

1. Install and open Termux.
2. Run:

       mkdir -p ~/.termux
       nano ~/.termux/termux.properties

3. Add or update:

       allow-external-apps = true

4. Save the file and fully restart Termux.
5. In Android Settings → Apps → OpenBot Mobile → Permissions → Additional permissions, grant **Run commands in Termux environment**.
6. In OpenBot → Settings, test the Termux connection.

## Debian status and installation

The status check is read-only. It checks whether `proot-distro` is available and whether the Debian container is registered:

       proot-distro list -q

When Debian is absent, OpenBot offers a confirmation dialog. After confirmation, it runs fixed commands:

       pkg update -y
       pkg install -y proot-distro
       proot-distro install debian

It then starts the installed container and reads `/etc/os-release` and `uname -m`. No user-provided shell text or Agent profile values are interpolated into the command.

The Debian installation downloads a root filesystem and can take several minutes or consume significant network data. Use Wi-Fi where possible. The operation has a 30-minute timeout. The app shows success only when the command returns exit code zero and the unique completion marker. A UI spinner or partial output never counts as installation success.

The current bridge has no in-app cancellation for an active Termux installation. Do not uninstall Termux or clear its data while installation is running. After a timeout, inspect Debian status before attempting another installation; the process may have continued inside Termux.

## Debian startup verification

The read-only startup check runs:

       proot-distro login debian -- /bin/sh -c '<diagnostic>'

It reads the OS release and CPU architecture. A successful result confirms that the installed Debian root filesystem starts and can execute a shell command. It does not prove that a user-selected agent CLI is installed.

## Play Protect: App scan recommended

Google Play Protect may show **App scan recommended** for an APK installed outside Google Play when it has not seen the application before. This prompt asks for an unknown application to be scanned; it does not say that the application was identified as malware. Select **Scan app** and wait for the result. The app cannot suppress or bypass this Android system security prompt.

Stable signing is checked in CI by comparing the APK certificate SHA-256 fingerprint with the repository keystore. That prevents accidental signer changes, but does not itself register a sideloaded app with Google Play Protect.

## Security boundaries

- All shell commands are fixed constants.
- Agent names, executable names and arbitrary user-entered text are not interpolated into shell commands.
- The result receiver is non-exported.
- Request IDs reject stale responses.
- Outputs are bounded and operations have timeouts.
- Debian installation requires explicit confirmation in the app.

Official documentation:
- Termux RUN_COMMAND: https://github.com/termux/termux-app/wiki/RUN_COMMAND-Intent
- Termux installation: https://github.com/termux/termux-app
- PRoot-Distro: https://github.com/termux/proot-distro
- Google Play Protect developer guidance: https://developers.google.com/android/play-protect/warning-dev-guidance
