<div align="center">

# Openbot Mobile

**Run AI coding agents entirely on your Android phone — no PC, no VPS, no cloud account.**

[![Latest release](https://img.shields.io/github/v/release/m77460289-gif/openbot-mobile?label=release)](https://github.com/m77460289-gif/openbot-mobile/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Android-7.0%2B-3ddc84?logo=android&logoColor=white)](#requirements)
[![CI](https://github.com/m77460289-gif/openbot-mobile/actions/workflows/ci.yml/badge.svg)](https://github.com/m77460289-gif/openbot-mobile/actions/workflows/ci.yml)

**English** · [فارسی](README.fa.md) · [Developer guide](README.dev.md)

</div>

## What is Openbot Mobile?

Openbot Mobile is a standalone Android app that turns your phone into a local AI-agent workstation. It connects to a lightweight **openbot host** running inside [Termux](https://f-droid.org/packages/com.termux/) on the same device, and talks to [OpenCode](https://opencode.ai) through the Agent Client Protocol (ACP).

Everything stays on your phone: agents, chat history, approvals, files, and the host's SQLite database. There is no relay server, no analytics, and no cloud account — only the model requests you trigger through your own OpenCode setup.

## Highlights

| Area | What you get |
|---|---|
| **One-tap host setup** | Install and start the host in Termux from inside the app. Downloads `install-host.sh` and `host.js` from GitHub Releases, verifies SHA-256, starts the host, and pairs automatically. No repo clone, no QR scanning. |
| **In-app host start & auto-start** | If the host is stopped later or the app/Termux was closed, reopening the app (with **Start host automatically** enabled, on by default) or tapping **Start host** in the offline banner or Settings brings the installed host back without opening Termux or downloading anything. Local loopback connections only. |
| **OpenCode check & auto-install** | A thorough in-app check scans `PATH`, Termux package metadata, `$HOME`, and `$PREFIX`. Only a binary that passes real identity checks (`--version` + `--help`) is accepted; lookalikes and broken Linux binaries are listed with a reason. Auto-install uses the official Termux `opencode` package and does nothing if real OpenCode is already present. |
| **Agents** | Create, edit, pin, archive, and delete agents with their own emoji, color, instructions, model, reasoning effort, mode (`build`/`plan`), approval policy (`ask`/`auto`), and workspace under `~/Openbot_mobile/agents/`. |
| **Chat** | Live streaming text and thinking, Markdown with copyable code blocks, tool-call cards, stop/cancel, message queue, history pagination, retry for failed messages, quoting into the composer, per-agent composer drafts (text and uploaded attachments) restored after leaving chat or restarting and cleared after a successful send, pinned messages with a jump-to-message list, per-agent chat search with Persian/English normalization, highlighted snippets, pagination, and jump-to-message, plus local unread badges, last-message previews on agent cards, and a jump to the first unread reply when opening a chat. |
| **Approvals** | Tool approval cards with **Allow once / Always / Deny**, a dedicated pending-approvals view, and a badge on the agents list. |
| **Files & attachments** | Attach photos and files from the system picker; browse workspace folders; view, edit, create, upload, delete, and share files. |
| **Offline-first** | SQLite cache, exactly-once outbox (`clientMessageId`), automatic WebSocket reconnect with backoff, and `seq`-based event replay. |
| **Notifications** | Local notifications when a reply finishes, fails, or needs approval while the app is in the background; tapping one opens that chat. |
| **Bilingual & themed** | Full Persian (RTL) and English UI with proper isolation for mixed Persian/English text, Vazirmatn/Inter fonts, and light / dark / system themes. |
| **Hardened by default** | Token in SecureStore, host bound to `127.0.0.1`, `FLAG_SECURE` on sensitive screens, `allowBackup=false`, cleartext limited to loopback, sensitive permissions blocked, and debug tooling removed from release builds. |

## Requirements

- Android 7.0 (API 24) or newer; tested on Android 12–16, built against Android 17 (`compileSdk 37`) and 16 KB page-size ready.
- [Termux](https://f-droid.org/packages/com.termux/) from F-Droid (not the outdated Play Store build) opened at least once.
- Internet access for package installation and model requests.
- OpenCode — installed for you by the app or the host installer, or manually with `pkg install -y opencode`.

## Download & install

Get the latest APK from [GitHub Releases](https://github.com/m77460289-gif/openbot-mobile/releases/latest). Every release is signed with the same key, so newer versions install as upgrades and keep your data.

| APK | Best for |
|---|---|
| `openbot-mobile-<version>-vc<code>-arm64-v8a.apk` | Modern 64-bit phones — recommended for almost everyone, smallest download (~23 MB) |
| `openbot-mobile-<version>-vc<code>-armeabi-v7a.apk` | Older 32-bit ARM devices |
| `openbot-mobile-<version>-vc<code>-x86.apk` | x86 emulators/devices |
| `openbot-mobile-<version>-vc<code>-x86_64.apk` | x86_64 emulators/devices |
| `openbot-mobile-<version>-vc<code>-universal.apk` | All four ABIs in one file (larger) |

Each release also ships `host.js`, `install-host.sh`, and `SHA256SUMS.txt`. Verify downloads with `sha256sum -c SHA256SUMS.txt`.

### Installing on Android 16/17

Openbot Mobile is distributed directly, outside Google Play. On Android 16/17 you may see a Play Protect warning or Android's new developer-verification prompt. **Do not disable the Play Store or Play Protect** — that does not fix developer verification and removes malware protection from your phone.

- Verify the APK first with `sha256sum -c SHA256SUMS.txt` (every release is signed with certificate SHA-256 `86214ba8…bf73f`).
- At the Play Protect prompt choose **More details → Install anyway**.
- If Android developer verification blocks the install (in 2026 this applies only to installs **from participating stores** — Google Play, Galaxy Store, GetApps, etc. — in Brazil, Indonesia, Singapore and Thailand; direct APK sideloads and other stores are not yet subject; global in 2027), install over ADB or use Android's advanced flow (one-time per device: Developer options → confirm → reboot → 24-hour wait → biometric/PIN; enable for 7 days or indefinitely). Devices physically located in comprehensively sanctioned countries (Iran included) are not subject to the check.

  ```bash
  adb install -r openbot-mobile-<version>-vc<code>-arm64-v8a.apk
  ```

- To make normal installation work for everyone: register `app.openbotmobile.mobile` with certificate `86214ba8…bf73f` in Android Developer Console with a **full distribution account** ($25 + government-ID verification; unlimited installs) or a verified **Play Console** account, or publish it on Google Play / a participating store. A free **limited-distribution account** (no government ID; up to 50 devices with QR/link invitations accepted on each device) is meant for friends, family and students, not public distribution. Registering needs the maintainer's Google account and identity verification; until then ADB or the advanced flow is the per-user path in enforcement regions.

- Full walkthrough, APK checks and steps if the app installs but won't open: [`docs/ANDROID-17.md`](docs/ANDROID-17.md).

## Quick start

1. **Install Termux** from F-Droid and open it once.
2. **Open Openbot Mobile** and tap **Set up & connect automatically** on the welcome screen. Grant the Termux `RUN_COMMAND` permission when asked.
3. **Done.** The app enables `allow-external-apps` in Termux (or shows the two commands if it is off), installs `curl`/`unzip`/Bun and OpenCode if needed, starts the host, pairs, and opens your agents list.
4. **Next time:** if the host is off, just reopen the app; with **Start host automatically** enabled in Settings it starts the host without opening Termux. If auto-start is off, tap **Start host** in the offline banner or Settings instead.

If OpenCode is already installed but you are not sure it is genuine, open **Settings → OpenCode in Termux** and tap **Check OpenCode in Termux** or **Install OpenCode automatically**.

<details>
<summary>Manual host installation (fallback)</summary>

```bash
# In Termux
echo 'allow-external-apps=true' >> ~/.termux/termux.properties
termux-reload-settings
curl -fsSL https://github.com/m77460289-gif/openbot-mobile/releases/latest/download/install-host.sh \
  | OPENBOT_RELEASE_BASE=https://github.com/m77460289-gif/openbot-mobile/releases/latest/download bash -s -- --start
```

On Termux the installer validates OpenCode's identity. If it is missing, it installs the official Termux package with `pkg` and puts `$PREFIX/bin` ahead of `~/.opencode/bin` in `PATH`.

</details>

## OpenCode in Termux

OpenCode is **not** installed from its Linux installer on Android — those binaries need glibc/musl and fail on Termux, and the npm package rejects Android. The official Termux package `opencode` is the supported source (v2.6.6 verified).

Three tested installation methods:

```bash
# 1. Official Termux repository (recommended — same as the app's auto-install)
pkg update && pkg install -y opencode

# 2. Direct APT install (same package, bypasses pkg)
apt update && apt install -y opencode

# 3. Download and install a local .deb
pkg update && apt-get download opencode && pkg install -y ./opencode_*.deb
```

The in-app check accepts a binary only when:

- `opencode --version` exits 0 and prints an OpenCode version marker (e.g. `opencode v2.6.6`), and
- `opencode --help` exits 0 and contains the OpenCode CLI title and ACP markers.

Files such as `opencode-pty-*` or a leftover Linux binary in `~/.opencode/bin` are rejected and shown with a reason, so they cannot shadow the real CLI.

## Privacy & security

- All app data, host data, and workspaces stay on the device. No analytics, ads, telemetry, or relay server.
- The host listens only on `127.0.0.1:4780` and requires a bearer token stored in Android SecureStore.
- Only necessary permissions are requested; camera, microphone, contacts, location, SMS, and external storage permissions are blocked in the manifest.
- Android backup and cleartext traffic are disabled; screens with tokens or settings use `FLAG_SECURE`.
- Full threat model and MASVS mapping: [`docs/SECURITY.md`](docs/SECURITY.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| Auto setup mentions `allow-external-apps` | Run `echo 'allow-external-apps=true' >> ~/.termux/termux.properties` and `termux-reload-settings` in Termux, then retry. |
| Auto setup asks for Termux permission | Enable **Run command** (Termux `RUN_COMMAND`) for Openbot Mobile in Android app settings, or use the manual command above. |
| Host is off after closing the app/Termux | Reopen the app so **Start host automatically** brings it back, or tap **Start host** in the offline banner/Settings. If Termux was force-stopped from Android Settings, open Termux once and try again. |
| OpenCode not found, or a lookalike is rejected | Open **Settings → OpenCode in Termux** and use **Check** to see rejected paths/reasons or **Install automatically**. Manual: `pkg update && pkg install -y opencode`. |
| `openbot-host doctor` says OpenCode is missing | Install it with `pkg update && pkg install -y opencode`, then run `openbot-host restart --no-qr`. |
| “Connection lost” banner keeps showing with a VPN | Recent APKs bypass local proxy settings for loopback traffic. In Expo Go or older builds, turn the VPN off or exclude localhost. |
| `adb install` fails on MIUI | Enable **Install via USB** and **USB debugging (Security settings)** in Developer options, or install the APK manually from a file manager. |
| Play Protect / developer verification blocks installing on Android 16/17 | Do **not** disable the Play Store or Play Protect. Verify the APK checksum, choose **More details → Install anyway**, or install with `adb install -r <apk>` (or Android's advanced flow). See [`docs/ANDROID-17.md`](docs/ANDROID-17.md). |
| App installs on Android 17 but won't open | Use the `arm64-v8a` APK (or `universal`), check Android **Advanced Protection**, run `adb shell pm clear app.openbotmobile.mobile`, reinstall, and capture `adb logcat -b crash -d`. |
| Host stops while the app is in the background | Disable battery optimization for Termux; `openbot-host start` enables `termux-wake-lock` when available. |

Useful host diagnostics in Termux: `openbot-host status`, `openbot-host doctor`, `openbot-host logs -n 50`, `openbot-host restart --no-qr`.

## Documentation

| Document | Contents |
|---|---|
| [`README.dev.md`](README.dev.md) | Developer guide: architecture, repository layout, build, tests, host CLI/env vars, release process |
| [`docs/PRD.md`](docs/PRD.md) | Product requirements, user flows, acceptance criteria |
| [`docs/FEATURE-ROADMAP.md`](docs/FEATURE-ROADMAP.md) | Incremental feature roadmap (Persian), status, deferred cloud/account features |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Mobile app, host, ACP adapter, Termux bridge, OpenCode setup |
| [`docs/PROTOCOL.md`](docs/PROTOCOL.md) | REST API, WebSocket events, error codes |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Threat model, token handling, file sandbox, installer hardening |
| [`docs/TEST-PLAN.md`](docs/TEST-PLAN.md) | Test strategy, automated coverage, device checklist |
| [`docs/RELEASE.md`](docs/RELEASE.md) | Release workflow, signing, Play Store notes |
| [`docs/ANDROID-17.md`](docs/ANDROID-17.md) | Installing on Android 16/17, Play Protect / developer verification, APK verification, troubleshooting |

## License

[MIT](LICENSE) © 2026 Openbot_mobile contributors

This project is an independent codebase. It does not copy code or assets from the OpenBot project; see [`docs/LICENSE-NOTES.md`](docs/LICENSE-NOTES.md), which also notes the trademark check required before any app-store publication.
