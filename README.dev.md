# Openbot Mobile — Developer Guide

This guide is for people who want to build, test, or contribute to Openbot Mobile. For the product overview and installation instructions, see [`README.md`](README.md) (English) or [`README.fa.md`](README.fa.md) (فارسی).

Most design and specification documents under [`docs/`](docs/) are written in Persian, with technical terms and commands kept in English.

## Tech stack

| Part | Location | Stack |
|---|---|---|
| Android app | `apps/mobile` | Expo SDK 58, React Native 0.88, Expo Router, TypeScript, Zustand, `expo-sqlite`, `expo-secure-store`, `expo-notifications` |
| Local host | `apps/host` | Bun + TypeScript, HTTP + WebSocket on `127.0.0.1:4780`, SQLite, Bearer token, ACP client |
| Agent provider | `apps/host/src/acp` | OpenCode over ACP (`opencode acp`, newline-delimited JSON-RPC over stdio) |
| Shared package | `packages/contracts` | Types, constants, pairing payload parser, `HOST_VERSION` |
| Native module | `apps/mobile/modules/termux-runner` | Local Kotlin Expo module: `runTermuxCommand`, `isTermuxInstalled`, `hasTermuxPermission`, `setSecureFlag`, `openTermux`, `openAppSettings` |
| Release automation | `.github/workflows/android-release.yml` | GitHub Actions: typecheck, tests, host bundle, signed APKs, ABI splits, checksums, GitHub Release |

### Architecture at a glance

```text
Mobile app (Expo / RN)  ──HTTP + WS /v1/* (127.0.0.1:4780, Bearer token)──▶  Host (Bun, Termux)
       │                                                                           │
       └── RUN_COMMAND intent via local termux-runner module ──▶ Termux             └── ACP / stdio ──▶ opencode acp
```

- The host binds only to loopback; the app connects to `http://127.0.0.1:4780`.
- One ACP process per active agent, with persisted sessions (`session/load`, falling back to `session/new`).
- OpenCode CLI identity is validated before use: `--version` must exit 0 with an `opencode` + semver marker, and `--help` must exit 0 with the OpenCode CLI title and ACP markers. `resolveOpenCodeCli` scans every `PATH` entry so a broken lookalike earlier in `PATH` (for example `~/.opencode/bin/opencode`) cannot shadow the real binary.
- On Termux, OpenCode is installed only from the official Termux package (`pkg install -y opencode`); Linux curl/npm/bun installers are not supported on Android.

More detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/PROTOCOL.md`](docs/PROTOCOL.md), [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md).

## Repository layout

```text
Openbot_mobile/
  .github/workflows/
    android-release.yml     Build + test + publish APKs/host.js/install-host.sh
    ci.yml                  Typecheck, host + mobile tests, bundle checks
  apps/
    mobile/                 Expo / React Native app
      app/                  Expo Router routes (onboarding, connect, tabs, agent chat/files, settings)
      src/components/       UI kit, AutoHostSetup, OpenCodeSetup, HostStartPill, chat/files/agent components
      src/lib/              api, client, ws, hostSetup, hostControl, useHostStart, opencodeScripts, opencodeSetup, i18n, bidi, theme, ...
      src/store/            settings, session, data (Zustand)
      modules/termux-runner Local Kotlin module (RUN_COMMAND bridge)
      plugins/              Config plugins: local-proxy-bypass, security-hardening, release-signing, abi-splits
    host/                   Bun host (server, runtime, store, acp, files, cli) and tests
  packages/
    contracts/              Shared types, constants and pairing payload parser
  docs/                     PRD, architecture, protocol, data model, security, design, test plan, release
  scripts/
    install-host.sh         Local installer: builds bundle and installs `openbot-host` wrapper
    install-host-remote.sh  Standalone release installer (published as `install-host.sh`)
    dev.sh                  Dev helper (host/mobile/all/test/typecheck)
    generate-assets.ts      Icon/splash asset generator
  spike/                    Phase-0 ACP probe scripts
```

## Prerequisites

- **Bun 1.4.5** (runtime, package manager, test runner, host bundler).
- **Node 22+** is optional; on Termux `node` is usually absent and all `package.json` scripts call `bun node_modules/...` directly.
- Android builds require **JDK 17 + Android SDK 37 + NDK 27.1.12297006 + CMake 3.30.5**. Local Android SDK is not required if you use GitHub Actions.
- For device testing: wireless ADB and Termux with `allow-external-apps=true`.

## Setup & development

```bash
bun install

./scripts/dev.sh host         # run the host in the foreground
./scripts/dev.sh mobile       # run the Expo dev server
./scripts/dev.sh all          # host in background + Expo in foreground
./scripts/dev.sh test         # host + mobile tests
./scripts/dev.sh typecheck    # typecheck host + mobile
```

### Build channels

`EXPO_PUBLIC_BUILD_CHANNEL` accepts `dev`, `preview`, or `release` (default: `dev` when `__DEV__`, otherwise `release`).

- `dev`: debug/logging screens and `/logs` route are available.
- `preview` / `release`: the "Debug" section is hidden, `/logs` redirects to settings, and the Babel plugin in `apps/mobile/babel.config.js` strips all `console.*` and `debugger` statements from app source.
- Test and release builds use the `release` channel so they match production behavior.

### Expo Go limitations

Expo Go does not include the local `termux-runner` native module or the `with-local-proxy-bypass` plugin. Automatic host setup and OpenCode check/install show a "only available in the installed Android app" message; use the manual pairing code/commands and keep VPNs off while testing in Expo Go.

## Tests

```bash
bun run typecheck             # host + mobile TypeScript
bun run host:test             # 67 pass, 3 skip (real OpenCode tests skipped by default)
bun run mobile:test           # 39 bidi/i18n + pin/quote/search/host-control tests
bun run test                  # host:test + mobile:test
bun run host:build            # build apps/host/dist/host.js
OPENBOT_REAL_TEST=1 bun test apps/host/test/real-opencode.test.ts   # real model test, needs installed OpenCode
cd apps/mobile && bun run export:android   # Android bundle check (outputs to apps/mobile/dist)
```

Coverage highlights:

- `apps/host/test/opencode-setup.test.ts`: generated detect/install script parsers, `bash -n` validation of generated scripts and installers, identity markers, `resolveOpenCodeCli` PATH scanning and lookalike rejection.
- `apps/host/test/host-flows.test.ts`: full agent → message → stream → completion flow, cancellation, retries, approvals, restart recovery, uploads, WebSocket events, auth errors.
- Store/parser/security tests: SQLite CRUD, pagination, queue, path traversal/symlink rejection, size limits, pairing payload, log redaction, auth throttling.
- Manual CLI/installer checks and the device checklist are tracked in [`docs/TEST-PLAN.md`](docs/TEST-PLAN.md).

## Host CLI & configuration

Running `openbot-host` in Termux (installed by either installer):

```text
openbot-host start [--no-qr]        Start host in background and print QR/URI
openbot-host stop                   Stop host
openbot-host restart [--no-qr]      Restart host
openbot-host status                 Show URL, OpenCode status, agent count
openbot-host logs [-n N] [-f]       Show host logs
openbot-host pair [--no-qr]         Show pairing URI/QR again
openbot-host token [rotate]         Show or rotate token (stop host before rotating)
openbot-host doctor                 Diagnose environment, DB, port and OpenCode identity
openbot-host uninstall [--purge] [--purge-workspaces]
```

Environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `OPENBOT_MOBILE_DATA` | `~/.local/share/openbot-mobile` | Host data, `host.json`, logs |
| `OPENBOT_MOBILE_WORKSPACES` | `~/Openbot_mobile/agents` | Agent workspace root |
| `OPENBOT_MOBILE_PORT` | `4780` | Loopback HTTP/WS port |
| `OPENBOT_OPENCODE_CMD` | `opencode` | OpenCode command name/path |
| `OPENBOT_LOG_LEVEL` | `info` | Log verbosity |
| `OPENBOT_MAX_CONCURRENT_TURNS` | `2` | Global concurrent turn limit |
| `OPENBOT_IDLE_TIMEOUT_MS` | 15 minutes | Idle session timeout |
| `OPENBOT_RELEASE_BASE` | GitHub `releases/latest/download` | Base URL for remote installer downloads |
| `EXPO_PUBLIC_HOST_RELEASE_BASE` | `releases/latest/download` | Release base embedded in the APK for in-app auto setup |
| `EXPO_PUBLIC_BUILD_CHANNEL` | `dev` / `release` | App build channel |

`openbot-host start` enables `termux-wake-lock` when available.

### Installers

- **`scripts/install-host.sh`** (repo installer): builds the host bundle locally, installs `host.js` and the `$PREFIX/bin/openbot-host` wrapper, validates OpenCode identity, installs the official Termux `opencode` package if missing, and puts `$PREFIX/bin` ahead of `~/.opencode/bin` in `PATH`.
- **`scripts/install-host-remote.sh`** (published as `install-host.sh` in Releases): downloads `host.js` and `SHA256SUMS.txt` from `OPENBOT_RELEASE_BASE`, verifies SHA-256, installs the wrapper, then handles OpenCode the same way. On non-Termux Linux it can fall back to the official OpenCode installer. Options: `--no-prereqs`, `--start`, `OPENBOT_HOST_BUNDLE`, `OPENBOT_INSTALL_DIR`, `OPENBOT_RELEASE_BASE`.

The in-app auto setup script (`apps/mobile/src/lib/hostSetup.ts`) downloads `SHA256SUMS.txt` and `install-host.sh` with Bun, verifies the installer checksum, runs it with `OPENBOT_RELEASE_BASE`, restarts the host with `--no-qr`, and reads the pairing URI via `pair --no-qr`.

The OpenCode check/install card (`apps/mobile/src/lib/opencodeScripts.ts`) uses fixed, read-only detect and pkg-install scripts that emit `OPENBOT_OPENCODE_*` markers on stdout and always exit 0 so the app can parse markers and show redacted error tails.

## Release process

Releases are produced exclusively by GitHub Actions (`.github/workflows/android-release.yml`) using the existing vc9 release signing key. Every release publishes eight assets:

- five APKs (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`, `universal`) with the same `versionCode` (`android.versionCode` in `apps/mobile/app.json`) and `versionName`;
- `host.js`, `install-host.sh`, and `SHA256SUMS.txt`.

Every APK is validated in CI with `apksigner` and `scripts/check-apk-compat.py` (package/version, minSdk 24, targetSdk ≥ 35, compileSdk ≥ 37, hardened manifest attributes, ELF class + 16 KB alignment for 64-bit ABIs and 4 KB for 32-bit ABIs, v2 signature and pinned certificate `86214ba8…bf73f`). Local check: `python3 scripts/check-apk-compat.py --version 0.2.3 --version-code 15 <APKs...>`.

Direct installs on Android 16/17 and Android developer-verification rules are covered in [`docs/ANDROID-17.md`](docs/ANDROID-17.md).

Versions are bumped together in `apps/mobile/app.json` (`version`, `android.versionCode`), root and workspace `package.json` files, and `HOST_VERSION` in `packages/contracts/src/index.ts`. Versions containing `-` (e.g. `0.2.0-rc.1`) are published as pre-releases and built on the `release` channel.

Test build without publishing:

```bash
gh workflow run android-release.yml --ref main \
  -f version=0.2.3 -f version_code=15 -f tag=v0.2.3 -f publish=false
```

Final release (or push tag `v0.2.3` after committing the version bump):

```bash
gh workflow run android-release.yml --ref main \
  -f version=0.2.3 -f version_code=15 -f tag=v0.2.3 \
  -f prerelease=false -f publish=true
```

Full details (signing secrets, certificate fingerprint, Play Store checklist, versioning rules) are in [`docs/RELEASE.md`](docs/RELEASE.md).

## Contributing

Read [`AGENTS.md`](AGENTS.md) before opening a PR. In short:

- **Update docs with every behavior change.** The table in `AGENTS.md` maps change types to the documents that must be updated (`PRD`, `ARCHITECTURE`, `SECURITY`, `DESIGN`, `TEST-PLAN`, `RELEASE`, `README*`).
- Keep the version numbers in sync across app, host, contracts, and package manifests.
- Run at least `bun run typecheck`, `bun run host:test`, and `bun run mobile:test` (`bun run test` runs both test suites); for app changes also run `cd apps/mobile && bun run export:android`.
- Never commit `graphify-out/`, APKs/AABs, keystores, signing secrets, `.env` files, `node_modules/`, or build output.
- After significant architecture/code-structure changes, refresh the knowledge graph with `graphify update .` and `graphify cluster-only .`, preserving curated labels in `graphify-out/.graphify_labels.json` (output stays untracked).

## Developer troubleshooting

- **`EAS` fingerprint hangs:** run with `EAS_SKIP_AUTO_FINGERPRINT=1`.
- **EAS upload returns `403 AccessDenied ... not available in your location`:** enable a VPN and retry (EAS is legacy; GitHub Actions is the primary release path).
- **Interrupted APK/artifact download:** resume with `curl -C - -o app.apk "<url>"`.
- **MIUI `adb install` fails with `INSTALL_FAILED_USER_RESTRICTED`:** enable "Install via USB" and "USB debugging (Security settings)", or install manually from a file manager.
- **`~/.opencode/bin/opencode` is a broken Linux binary:** leave it alone — the app, installers, host provider, and `openbot-host doctor` reject it and keep `$PREFIX/bin` earlier in `PATH`. Reinstall the official package with `pkg install -y opencode`.
- **VPN blocks WebSocket in Expo Go:** the release APK installs a `ProxySelector` via `with-local-proxy-bypass` to bypass proxies for loopback/LAN; Expo Go does not, so turn the VPN off while testing there.
- **Android 16/17 blocks or warns on direct APK installs:** do not disable the Play Store or Play Protect. Verify checksums/signature, use ADB (`adb install -r`) or Android's advanced flow, and see [`docs/ANDROID-17.md`](docs/ANDROID-17.md) for the crash-on-launch checklist.

## Documentation index

| Document | Contents |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | Product requirements, user flows, acceptance criteria, release status |
| [`docs/FEATURE-ROADMAP.md`](docs/FEATURE-ROADMAP.md) | Incremental feature roadmap, status, deferred cloud/account features (Persian) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | App/host/ACP architecture, Termux bridge, OpenCode setup scripts |
| [`docs/PROTOCOL.md`](docs/PROTOCOL.md) | REST endpoints, WebSocket events, error codes |
| [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md) | Host and app SQLite schemas, migrations, cache keys |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Threat model, token storage, file sandbox, MASVS mapping |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Design system, RTL/Persian rules, components, screens |
| [`docs/TEST-PLAN.md`](docs/TEST-PLAN.md) | Automated tests, manual device checklist, release criteria |
| [`docs/RELEASE.md`](docs/RELEASE.md) | GitHub Actions, signing, EAS, Play Store, checklists |
| [`docs/ANDROID-17.md`](docs/ANDROID-17.md) | Android 16/17 sideloading, Play Protect / developer verification, APK verification, crash checklist |
| [`docs/LICENSE-NOTES.md`](docs/LICENSE-NOTES.md) | MIT license, OpenBot differences, trademark note |
| [`AGENTS.md`](AGENTS.md) | Documentation-update rules for contributors and AI agents |

## License

[MIT](LICENSE) © 2026 Openbot_mobile contributors
