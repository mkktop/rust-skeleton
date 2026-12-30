<p align="center">
  <img src="src-tauri/icons/128x128.png" width="80" height="80" alt="">
</p>

<h1 align="center">Rust Skeleton</h1>

<p align="center">
  <strong>Build Windows and macOS desktop apps with Tauri, Vue and Rust.</strong>
</p>

<p align="center">
  <a href="https://github.com/mkktop/rust-skeleton/actions/workflows/windows.yml"><img src="https://github.com/mkktop/rust-skeleton/actions/workflows/windows.yml/badge.svg?branch=main" alt="Windows CI"></a>
  <a href="https://github.com/mkktop/rust-skeleton/actions/workflows/macos.yml"><img src="https://github.com/mkktop/rust-skeleton/actions/workflows/macos.yml/badge.svg?branch=main" alt="macOS CI"></a>
  <a href="src-tauri/Cargo.toml"><img src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&amp;logoColor=white" alt="Tauri 2"></a>
  <a href="frontend/package.json"><img src="https://img.shields.io/badge/Vue-3-42B883?logo=vuedotjs&amp;logoColor=white" alt="Vue 3"></a>
  <a href="frontend/tsconfig.json"><img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript 5"></a>
  <a href="Cargo.toml"><img src="https://img.shields.io/badge/Rust-2024-CE5B32?logo=rust&amp;logoColor=white" alt="Rust edition 2024"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <b>English</b>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#create-an-app">Create an app</a> ·
  <a href="#desktop-modules">Desktop modules</a> ·
  <a href="docs/UI.md">UI components</a> ·
  <a href="#development">Development</a> ·
  <a href="#build-and-release">Build and release</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

All rights reserved. Public visibility does not grant permission to reuse or distribute this code. See [LICENSE](LICENSE).

Generate a standalone app for **Windows x64 or macOS (Apple Silicon and Intel)** from a desktop wizard or the command line. Choose from 24 optional modules, preview your icon and theme, and take the generated source with you. Each app has its own identifier, settings directory and release scripts.

<p align="center">
  <a href="docs/images/wizard-en.png"><img src="docs/images/wizard-en.png" width="760" alt="New project wizard showing icon and accent controls alongside a live preview of the Batch Tools splash screen"></a>
</p>

## Quick start

On macOS, install the Xcode command line tools, Git, Node.js 22.12+ with npm and stable Rust 1.94+. Production Mac builds also require Xcode, a Developer ID Application certificate and notarization credentials.

On Windows, install Git, Node.js 22.12+ with npm, Rust stable MSVC 1.94+, Visual Studio C++ Build Tools and WebView2. See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for setup instructions.

Clone the repository and install dependencies in PowerShell.

```powershell
git clone https://github.com/mkktop/rust-skeleton.git
cd rust-skeleton
npm ci
```

- **Explore the UI** with `npm run dev`. Open the [desktop wizard](#desktop-wizard) or try the [built-in examples](#built-in-examples).
- **Generate a project** with `npm run create`. Follow the prompts or copy the [command-line example](#command-line).
- **Work on the frontend** with `npm run web`. Stop the desktop dev process first because both modes use port `1420`. The browser uses mock data. Test project creation, tray behavior, file tasks and updates in the desktop app.

> You can generate, develop and package an app locally without a Cloudflare account or signing keys. Configure [in-app updates](#build-and-release) when you are ready to distribute it.

The UI starts in Simplified Chinese. Select **设置 → 常规 → 界面语言 → English** to switch languages. The interactive CLI prompts and detailed guides are in Simplified Chinese.

## Create an app

### Desktop wizard

Run `npm run dev` in the template directory and open **New project**.

1. **Project** — Enter a project name, display name, unique application ID and version. Pick a parent folder for the new project directory.
2. **Brand** — Choose a square PNG or SVG, then preview the accent color and splash screen. You can [change the branding](docs/BRANDING.md) later.
3. **Modules** — Start with Minimal, Recommended or All. Keep the text analysis example if you want a working reference for calling Rust from Vue.
4. **Create** — Check the output path and optionally initialize Git. Choose GitHub Releases, R2 or custom HTTPS mirrors, or leave them blank to defer updates, then select **Create project**.

The wizard generates source files only. Copy the startup commands from the result screen, stop the template process with `Ctrl+C`, then paste and run the commands. For a sibling project named `batch-tools`, run the following from the template directory.

```powershell
cd ../batch-tools
npm ci
npm run dev
```

### Command line

Already used the wizard? Skip to [Development](#development). To create an app from the terminal instead, run the following in the template root. Replace `com.example.batchtools` with your own ID and make sure the sibling directory `batch-tools` does not exist.

```powershell
npm run create -- --name batch-tools --product "Batch Tools" --id com.example.batchtools --accent jade --modules "tray,single-instance,sqlite,log-viewer" --git
cd ../batch-tools
npm run dev
```

The CLI installs dependencies, builds the frontend and checks the Rust workspace. This example enables a system tray, single-instance behavior and a log viewer. Selecting `sqlite` also enables background jobs and file drop. Open **Files** to process a batch.

**In selected and full modes, a new app without a business page opens Overview or Task Center.** Generated projects omit the wizard and, by default, the text analysis example. The [first page you register](#add-a-page) becomes the start page. Pass `--example` when creating the project to keep text analysis.

<details>
<summary><strong>Generator options and defaults</strong></summary>

| Option | Behavior |
| --- | --- |
| `--name` | Use lowercase letters, digits and hyphens. Start with a letter |
| `--product` · `--id` | Display name and application ID. Defaults are the project name and `com.example.<name>` |
| `--version` · `--dir` | Start at `0.1.0` in a sibling directory named after the project |
| `--example` · `--icon` | Keep the text analysis example or supply a square PNG or SVG icon. These options are independent |
| `--accent` | Choose `blue` (default), `indigo`, `ocean`, `jade`, `berry` or a hex color such as `"#067967"` |
| `--tagline` · `--no-splash` | Set the splash tagline or disable the splash screen |
| `--mode` | Choose `minimal`, `selected` (default) or `full` |
| `--modules` | Pass a comma-separated list, `all` or `none` to replace the default selection |
| `--github-repo` · `--r2-url` · `--static-url` | Public GitHub repository, R2 URL and custom HTTPS directory. Multiple sources are supported |
| `--platform` | `windows`, `macos` or `both`. Defaults to the host OS. macOS includes both architectures. |
| `--primary` · `--keygen` | Choose a primary source and optionally generate a dedicated signing key pair |
| `--git` · `--skip-check` | Initialize a local Git repository or skip dependency installation and build checks |

Use `npm run create -- --help` for the full syntax. The generator preserves existing directories and keys. If you generate a key, back up `$HOME/.tauri/<identifier>.key` and its password separately.

</details>

## Built-in examples

Run `npm run dev` from the template directory to try both examples. The screenshots show UI test data.

<p align="center">
  <a href="docs/images/text-stats.png"><img src="docs/images/text-stats.png" width="48%" alt="Text analysis showing character, line and UTF-8 byte counts"></a>
  <a href="docs/images/file-tasks.png"><img src="docs/images/file-tasks.png" width="48%" alt="File drop zone with a completed task and recent SQLite results"></a>
</p>

- **Text analysis** — Enter `你好 Rust` to see 7 characters, 1 line and 11 UTF-8 bytes. Follow the example to see how Vue calls a Rust command.
- **Files** — Drop text files onto the window and select **Count lines**. Rust reads files in chunks. Track progress, cancel or retry a job, then check **Recent results**.

## Desktop modules

Choose a generation mode in the wizard or pass `--mode` to the CLI.

- **Minimal** (`--mode minimal` or `--modules none` alone) generates a Vue page and a Tauri window. No router, persistence, logs, updater, example or release tools.
- **Selected** (default) keeps the shell and the selected modules with their dependencies. The recommended selection includes single instance, window state, log viewer and persistent settings. Use `--mode selected --modules none` for an empty shell.
- **Full** (`--mode full`) retains all 24 modules and release tools. All modules start enabled unless you specify `--modules`.

Providing an update source enables `updater`. Minimal mode rejects examples and update sources. Each project has an `AGENTS.md` guide and a `template.json` baseline. From the template repo, preview a change with `npm run modules -- ../my-app add tray,sqlite`. Append `--apply` to write the changes. Use `remove` to disable modules. The tool stops on conflicts with local edits.

| Area | Cargo features | Behavior |
| --- | --- | --- |
| Infrastructure | `settings` · `logging` · `diagnostics` · `updater` | Persistent preferences, file logs, diagnostics and recovery, signed updates |
| Files and downloads | `file-tools` · `downloads` | Recursive selection, batch copies, resumable and rate-limited downloads |
| Devices and messages | `serial` · `websocket` | Serial text and HEX I/O, WSS heartbeat and reconnect |
| App experience | `cache` · `multi-window` · `onboarding` | Local cache, companion window and welcome guide |
| Window management | `single-instance` · `window-state` | Focus the running app and restore window position, size and maximized state |
| Background utilities | `tray` · `autostart` · `shortcut` | Hide to tray, start at login and recall the window with a global shortcut |
| File processing | `drop-files` · `tasks` | Drop or select files, queue work, track progress, cancel and retry |
| Task results | `notifications` · `sqlite` | Notify on completion and store the last 50 successful results locally |
| Troubleshooting | `log-viewer` | Filter by level and keyword, then copy an entry or all matches |
| Settings backup | `settings-transfer` | Import and export preferences as JSON using native file dialogs |
| Service access | `http-client` · `credentials` | Test HTTPS connectivity and store access tokens in Windows Credential Manager or macOS Keychain |

See the [services guide](docs/SERVICES.md) for endpoint configuration, credentials, preferences backups and database migrations.

Release builds enter [safe mode](docs/RELIABILITY.md) after an interrupted session. You can also launch with `--safe-mode`. Export a local JSON report from recovery or Settings → Updates & diagnostics → Diagnostics. The report excludes raw logs and user input, and your preferences stay intact.

`sqlite` enables `tasks`, which enables `drop-files`. See the [desktop module reference](docs/DESKTOP.md).

## Development

Vue and Rust live in separate workspaces and ship together. Vue calls local Rust commands through Tauri's `invoke`. The installed app needs no separate HTTP service.

```mermaid
flowchart LR
    UI["Vue page"] --> API["TypeScript API"]
    API -->|invoke| CMD["Tauri commands"]
    CMD --> CORE["app-core · business logic"]
    CMD --> OS["Desktop integration · files and OS services"]
```

### Add a page

Run `npm run add -- page reports 报表 Reports` in a generated project. It registers a Vue page, Rust command and core test. Run `npm run contracts` after changing IPC types and `npm run check` to verify translations and types. See [module and upgrade instructions](docs/MODULES.md).

Follow the text analysis example from a pure Rust function to a working view.

1. Implement and test the logic in [app-core](crates/app-core/src/text_stats.rs). Run `cargo test -p app-core` independently of the UI.
2. Validate input and serialize results in [commands](src-tauri/src/commands/text_stats.rs). Register the command in [lib.rs](src-tauri/src/lib.rs). The example limits input to 1 MiB.
3. Wrap the call in [api.ts](frontend/src/features/text_stats/api.ts) and consume the typed result in the [Vue component](frontend/src/features/text_stats/TextStats.vue).
4. Register the title, icon and component in [pages.ts](frontend/src/app/pages.ts). The shell displays the page title. The first entry opens on launch. An empty list opens Overview or Task Center.

Generated apps include [shared UI components](docs/UI.md). Start with the searchable table example and reuse the form controls, dialogs, context menus and feedback messages.

For a batch processor, replace the chunk processing logic in [file_scan.rs](crates/app-core/src/file_scan.rs) and reuse the [task queue](src-tauri/src/files.rs). The [architecture guide](ARCHITECTURE.md) covers module boundaries and the source layout.

<details>
<summary><strong>Settings, logs and local storage</strong></summary>

- Press `Ctrl+K` to search pages and actions. Under Settings → Colors and layout, change the accent, radius, density, palette shortcut and navigation layout.
- Settings shows the configuration and log paths along with system, light and dark theme options. Browser preview uses separate `localStorage`.
- Desktop preferences live in `settings.json`. If the file is corrupt, the app uses defaults and creates a `settings-*.bak` backup before saving. An unknown schema version suspends writes.
- Logs rotate daily with up to seven files retained. Keep input contents, private keys and access credentials out of logs.
- SQLite stores result summaries. Closing the app stops unfinished tasks. The queue does not resume on restart.

</details>

## Build and release

Run these commands in the generated project root. **For a local installer, run `npm run build` and stop there.** Standard installers have no update endpoint.

| Goal | Command | Output |
| --- | --- | --- |
| Local installation | `npm run build` | Windows NSIS or macOS .app and .dmg in `target/release/bundle/` |
| Preview | `npm run release:plan` | Application, version and release notes. No keys required |
| Signed package | `npm run release` | Check, build and verify the current version in `target/updates/<version>/` |
| Verify again | `npm run release:verify` | Check the installer signature, version and local download with the public key |
| Publish to GitHub | `npm run release:publish -- --provider github` | Validate the tag and draft assets. Beta releases do not change Latest |
| Static export | `npm run release:publish -- --provider custom` | Export a directory for deployment on your own server |
| Publish to R2 | `npm run release:publish -- --provider r2` | Upload the verified installer and check it through the public URL before promoting the manifest |

For in-app updates, [configure public sources and a per-app signing key](docs/RELEASE.md) before distributing its first signed installer. Users of standard builds need to install that signed version manually once. **Keep private keys and R2 write credentials on the release machine or in CI secrets.** The Tauri updater signature is separate from Windows Authenticode and Apple Developer ID signing. Gather all configured architectures before publishing a shared manifest.

Before rollout, test an upgrade between two versions and confirm that preferences survive. These commands preview a patch bump, update the version and [changelog](CHANGELOG.md), then build a signed package locally. Upload separately with `npm run release:publish`.

```powershell
npm run release:plan -- patch --notes "Fix progress when retrying a task"
npm run release -- patch --notes "Fix progress when retrying a task"
```

Download test DMGs from the Artifacts section of [macOS CI](.github/workflows/macos.yml). Apple Silicon and Intel builds use ad hoc signatures, have no notarization or update endpoint and expire after 14 days. To build an ARM64 test image on Intel, select `cross` under Run workflow.

[Windows CI](.github/workflows/windows.yml) and [macOS CI](.github/workflows/macos.yml) check branches and pull requests. The [signing workflow](.github/workflows/release.yml) validates `vX.Y.Z` and `vX.Y.Z-beta.N` tags and archives the signed package by default. See the [release guide](docs/RELEASE.md) for opt-in uploads, retries and upgrade testing.

## Contributing

Run these checks before opening a pull request. For generator changes, test a newly created app as well.

```powershell
npm run test:create
npm run test:release
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
npm run build:web
```

After UI changes, run `npm ci --prefix tests/ui` and `npm test --prefix tests/ui` on Windows with Microsoft Edge installed. Windows CI runs the same suite in the template repository. The tests use the frontend build and mock desktop commands to cover both themes, three window sizes, pagination, menus, settings, safe mode and error reporting.

When [reporting an issue](https://github.com/mkktop/rust-skeleton/issues), include the OS version and architecture, enabled modules, steps to reproduce and sanitized error output. Linux packaging and updates remain unverified.
