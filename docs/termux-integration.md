# Termux integration

## Supported bridge

OpenBot uses Termux's documented com.termux.RUN_COMMAND service API. This avoids root access and does not require direct access to Termux's private application data directory.

The first bridge milestone only sends one fixed smoke-test command:

\`\`\`sh
printf %s OPENBOT_TERMUX_BRIDGE_OK
\`\`\`

The command is invoked as an argument array to Termux's sh; user input is not interpolated into the command. The result is returned through a one-shot mutable PendingIntent to an app-private, non-exported BroadcastReceiver.

## Required setup

1. Install the official Termux app from a trusted official distribution. The package must be com.termux.
2. Open Termux once so its initial environment is created.
3. In Termux, edit ~/.termux/termux.properties and add or update this property without deleting other settings:

   \`\`\`properties
   allow-external-apps = true
   \`\`\`

4. Save the file and restart Termux.
5. Open Android Settings → Apps → OpenBot Mobile → Permissions → Additional permissions. Grant **Run commands in Termux environment**.
6. Open OpenBot Mobile → Settings → Local runtime, refresh status and run the connection test.

## Security boundaries

- Termux execution is disabled until the app detects Termux and the Android permission is granted.
- The smoke test is fixed and read-only; it does not execute profile names, user-provided shell text or workspace commands.
- Results are capped before they reach the UI.
- The result receiver is not exported.
- Enabling allow-external-apps permits external command requests from apps that also hold Termux's RUN_COMMAND permission. Grant that Android permission only to apps the device owner trusts.

## Current limitations

A successful smoke test proves only that OpenBot can call Termux's command service and receive its response. It does not prove Debian PRoot is installed, does not create a PTY, and does not launch OpenCode or another agent. Those are later milestones.

The Termux bridge API and setup requirements are documented by the Termux project: https://github.com/termux/termux-app/wiki/RUN_COMMAND-Intent
