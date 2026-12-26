<p align="center">
  <img src="src-tauri/icons/128x128.png" width="80" height="80" alt="">
</p>

<h1 align="center">Rust Skeleton</h1>

<p align="center">
  <strong>Build a Windows desktop app with a Vue interface and a local Rust core.</strong>
</p>

<p align="center">
  <a href="https://github.com/mkktop/rust-skeleton/actions/workflows/windows.yml"><img src="https://github.com/mkktop/rust-skeleton/actions/workflows/windows.yml/badge.svg?branch=main" alt="Windows CI"></a>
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

<p align="center">
  <a href="docs/images/text-stats.png"><img src="docs/images/text-stats.png" width="48%" alt="Text analysis showing character, line and UTF-8 byte counts"></a>
  <a href="docs/images/file-tasks.png"><img src="docs/images/file-tasks.png" width="48%" alt="File drop zone with a completed task and recent SQLite results"></a>
</p>

Rust Skeleton is a Tauri starter for **Windows x64** desktop utilities, file processors and tray apps. The generator creates a standalone source tree with its own application ID, settings, version history and optional update URL. Each app can ship on its own schedule.

- **Choose your desktop features.** Select from 13 Cargo features. The binary registers the commands you enable, and Vue shows the corresponding controls.
- **Run file tasks in Rust.** The sample file queue reads in chunks, reports progress and supports cancellation and retries. Only metadata and results cross into the UI.
- **Ship an installer and updates.** Build an NSIS installer locally. Add Tauri signatures and Cloudflare R2 when you need in-app updates, using the same release scripts locally and in GitHub Actions.

The UI defaults to Simplified Chinese. To switch to English, open **设置 → 常规 → 界面语言** and select **English**. The detailed guides are in Simplified Chinese.

## Quick start

On Windows, install Git, Node.js 22.12+ with npm, stable Rust with the MSVC toolchain, Visual Studio C++ Build Tools and WebView2. See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for setup instructions.

```powershell
git clone https://github.com/mkktop/rust-skeleton.git
cd rust-skeleton
npm ci
npm run dev
```

The dev app opens on **New project**. Select **Text analysis** and replace the sample text with `你好 Rust`. The dashboard should show **7 characters, 1 line and 11 UTF-8 bytes**. To try a file task, drop a text file onto the window and select **统计行数** (count lines). The result appears under **最近记录** (recent results).

For browser-only UI work, stop the desktop process with `Ctrl+C` and run `npm run web`. Both modes use port `1420`. The browser preview uses mock data. Test tray behavior, file tasks and updates in the desktop window.

## Create an app

**Desktop wizard**　Run `npm run dev` and open **New project**.

1. Enter a project name, display name, identifier and version. Pick the parent folder for the new project directory.
2. Under **Brand**, choose a square PNG or SVG icon, preview accent colors, add a tagline or disable the splash screen. You can [adjust branding](docs/BRANDING.md) later.
3. Choose a preset and adjust the modules. SQLite history automatically includes background jobs and file drop. You can also keep the text analysis example.
4. Review the path, optionally initialize Git, configure a public R2 directory and generate a signing key. Select **Create project**, copy the startup commands, stop the template dev app to free its port, then run the commands in PowerShell.

The wizard generates local source files and leaves dependency installation and publishing to you. It preserves existing directories and keys. Back up `$HOME/.tauri/<identifier>.key` and its password separately. Project creation is available in the template desktop dev app. Browser mode previews the layout. Generated apps omit the wizard and its native commands.

**Command line**

Run `npm run create` in the template root for an interactive setup, or pass options directly. This example creates a sibling project with a system tray, single-instance behavior, a file queue and SQLite history.

```powershell
npm run create -- --name batch-tools --product "Batch Tools" --id com.example.batchtools --modules "tray,single-instance,sqlite,log-viewer" --git
cd ../batch-tools
npm run dev
```

The generator installs dependencies, builds the frontend and checks the Rust workspace. By default, it removes the text analysis example, so the app opens on Settings. Use a unique application ID in place of `com.example.batchtools` and choose a directory that does not exist yet.

<details>
<summary><strong>Generator options and defaults</strong></summary>

| Option | Behavior |
| --- | --- |
| `--name` | Use lowercase letters, digits and hyphens. Start with a letter |
| `--product` · `--id` | Display name and application ID. Defaults are the project name and `com.example.<name>` |
| `--version` · `--dir` | Start at `0.1.0` in a sibling directory named after the project |
| `--example` · `--icon` | Keep the text analysis example or supply a square PNG or SVG icon. These options are independent |
| `--accent` | Choose `indigo` (default), `ocean`, `jade`, `berry` or a hex color such as `"#067967"` |
| `--tagline` · `--no-splash` | Set the splash tagline or disable the splash screen |
| `--modules` | Pass a comma-separated list, `all` or `none` to replace the default selection |
| `--r2-url` · `--keygen` | Set a public HTTPS update directory. With a URL set, optionally generate a dedicated signing key pair |
| `--git` · `--skip-check` | Initialize a local Git repository or skip dependency installation and build checks |

Use `npm run create -- --help` for the full syntax. If generation fails, inspect the partial project before retrying with a new path.

</details>

## Desktop modules

The demo enables all 13 modules. Generated apps default to **single instance, window state and log viewer**. Edit the `default` list under `[features]` in the generated project's [Cargo.toml](src-tauri/Cargo.toml) and rebuild to change the selection.

| Area | Cargo features | Behavior |
| --- | --- | --- |
| Window management | `single-instance` · `window-state` | Focus the running app and restore window position, size and maximized state |
| Background utilities | `tray` · `autostart` · `shortcut` | Hide to tray, start at login and recall the window with a global shortcut |
| File processing | `drop-files` · `tasks` | Drop or select files, queue work, track progress, cancel and retry |
| Task results | `notifications` · `sqlite` | Notify on completion and store the last 50 successful results locally |
| Troubleshooting | `log-viewer` | Inspect, filter and refresh recent log entries |
| Settings backup | `settings-transfer` | Import and export preferences as JSON using native file dialogs |
| Service access | `http-client` · `credentials` | Test HTTPS connectivity and store access tokens in Windows Credential Manager |

See the [services guide](docs/SERVICES.md) for endpoint configuration, credentials, preferences backups and database migrations.

Release builds enter [safe mode](docs/RELIABILITY.md) after an interrupted session. You can also launch with `--safe-mode`. Export a local JSON report from recovery or Settings → Updates & diagnostics → Diagnostics. The report excludes raw logs and user input, and your preferences stay intact.

`sqlite` enables `tasks`, which enables `drop-files`. With `--modules none`, the app still includes themes, preferences, logging and the updater. See the [desktop module reference](docs/DESKTOP.md).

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

Follow the text analysis example from a pure Rust function to a working view.

1. Implement and test the logic in [app-core](crates/app-core/src/text_stats.rs). Run `cargo test -p app-core` independently of the UI.
2. Validate input and serialize results in [commands](src-tauri/src/commands/text_stats.rs). Register the command in [lib.rs](src-tauri/src/lib.rs). The example limits input to 1 MiB.
3. Wrap the call in [api.ts](frontend/src/features/text_stats/api.ts) and consume the typed result in the [Vue component](frontend/src/features/text_stats/TextStats.vue).
4. Register the title, icon and component in [pages.ts](frontend/src/app/pages.ts). The shell displays the page title. The first entry opens on launch. An empty list opens Settings.

Generated apps include [shared UI components](docs/UI.md). Start with the searchable table example and reuse the form controls, dialogs, context menus and feedback messages. The screenshots above use data from the UI test fixture.

For a batch processor, replace the chunk processing logic in [file_scan.rs](crates/app-core/src/file_scan.rs) and reuse the [task queue](src-tauri/src/files.rs). The [architecture guide](ARCHITECTURE.md) covers module boundaries and the source layout.

<details>
<summary><strong>Settings, logs and local storage</strong></summary>

- Settings shows the configuration and log paths along with system, light and dark theme options. Browser preview uses separate `localStorage`.
- Desktop preferences live in `settings.json`. If the file is corrupt, the app uses defaults and creates a `settings-*.bak` backup before saving. An unknown schema version suspends writes.
- Logs rotate daily with up to seven files retained. Keep input contents, private keys and access credentials out of logs.
- SQLite stores result summaries. Closing the app stops unfinished tasks. The queue does not resume on restart.

</details>

## Build and release

| Goal | Command | Output |
| --- | --- | --- |
| Local installation | `npm run build` | NSIS installer in `target/release/bundle/nsis/` |
| Preview | `npm run release:plan` | Application, version and release notes. No keys required |
| Signed package | `npm run release` | Check, build and verify the current version in `target/updates/<version>/` |
| Verify again | `npm run release:verify` | Check the installer signature, version and local download with the public key |
| Publish to R2 | `npm run release:publish` | Upload the verified installer and check it through the public URL before promoting the manifest |

Standard builds have no update endpoint. For in-app updates, [configure R2 and signing](docs/R2-UPDATES.md) before distributing the first signed installer. **Keep private keys and R2 write credentials on the release machine or in CI secrets.** The Tauri updater signature is separate from Windows Authenticode.

For a subsequent release, preview a patch bump, then update the version and [changelog](CHANGELOG.md) as part of the signed build. Both commands run locally.

```powershell
npm run release:plan -- patch --notes "Fix progress when retrying a task"
npm run release -- patch --notes "Fix progress when retrying a task"
```

[Windows CI](.github/workflows/windows.yml) checks branches and pull requests. The [signing workflow](.github/workflows/release.yml) validates `vX.Y.Z` tags and archives the signed package by default. See the [release guide](docs/RELEASE.md) for opt-in uploads, retries and upgrade testing.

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

When [reporting an issue](https://github.com/mkktop/rust-skeleton/issues), include the Windows version, enabled modules, steps to reproduce and sanitized error output. The signed release pipeline targets Windows x64. Packaging and updates on macOS and Linux remain unverified.
