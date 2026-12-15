# Termux integration

## Required bridge configuration

OpenBot connects to Termux through the official RUN_COMMAND service. The API requires:

- Termux 0.109 or newer when the caller needs command results.
- The Android permission com.termux.permission.RUN_COMMAND granted to OpenBot.
- allow-external-apps = true in ~/.termux/termux.properties.

OpenBot does not require root access.

## First-time setup

1. Install and open the official Termux app.
2. Run the following command in Termux:

       mkdir -p ~/.termux
       nano ~/.termux/termux.properties

3. Add or update this property without deleting other existing settings:

       allow-external-apps = true

4. Save the file and fully restart Termux.
5. In Android Settings → Apps → OpenBot Mobile → Permissions → Additional permissions, grant **Run commands in Termux environment**.
6. Open OpenBot Mobile → Settings → Local runtime and run **Test Termux connection**.

OpenBot displays a one-time security notice on first launch and explains what the permission enables. The permission is powerful: it permits the app to execute commands inside Termux. Only grant it to applications you trust.

## Debian status inspection

After the Termux bridge succeeds, OpenBot can run a fixed, read-only check:

       proot-distro list -q

This checks whether proot-distro exists and whether a Debian container is registered. It does not install packages or change the environment.

## Debian startup verification

When Debian is listed as installed, OpenBot can launch the existing container with a single non-interactive command:

       proot-distro login debian -- /bin/sh -c '<read-only diagnostic>'

The diagnostic reads /etc/os-release and uname -m and emits a unique success marker. It does not run apt, install packages, change files or start a persistent shell session. A successful check proves that the installed Debian rootfs can start and execute a basic shell command; it does not yet prove that a user-selected agent CLI is installed.

## Security boundaries

- The app requires the explicit Android RUN_COMMAND permission and the Termux allow-external-apps setting.
- Commands used by the bridge, Debian inspection and startup verification are fixed constants. Agent names, executable names and arbitrary user-entered text are never interpolated into shell commands.
- The result receiver is non-exported.
- Each request has a unique request ID so a late or stale response cannot be mistaken for the result of a newer request.
- Command responses are bounded before display and each operation has a timeout.

Official documentation:

- Termux RUN_COMMAND: https://github.com/termux/termux-app/wiki/RUN_COMMAND-Intent
- PRoot-Distro: https://github.com/termux/proot-distro
