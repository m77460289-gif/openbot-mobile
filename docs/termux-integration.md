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

## Connection-test behavior

The connection-test command is fixed and read-only. Termux can include terminal transcript text such as "[Process completed - press Enter]" after the command output. OpenBot therefore validates that the unique OPENBOT_TERMUX_BRIDGE_OK marker is present in the successful result instead of requiring stdout to equal the marker byte-for-byte.

The command is explicitly routed to Termux's app-shell runner and background mode. This keeps the smoke test out of an interactive terminal session.

## Debian inspection

After the bridge succeeds, the app can run a second fixed, read-only command. It checks whether proot-distro exists and lists installed container names using:

       proot-distro list -q

It does not install packages, download an image or modify the Termux environment. The output is used to identify whether Debian is already installed. The following milestone will add a user-confirmed Debian bootstrap flow.

## Security boundaries

- The app requires the explicit Android RUN_COMMAND permission and the Termux allow-external-apps setting.
- Commands used by the bridge and Debian inspection are fixed constants. The app does not insert Agent names, executable names or arbitrary user-entered text into shell commands.
- The result receiver is non-exported.
- Each request has a unique request ID so a late or stale response cannot be mistaken for the result of a newer request.
- Command responses are bounded before display and each operation has a timeout.

Official Termux documentation:
https://github.com/termux/termux-app/wiki/RUN_COMMAND-Intent

Official proot-distro documentation:
https://github.com/termux/proot-distro
