<p align="center">
  <img src="src-tauri/icons/128x128.png" width="80" height="80" alt="">
</p>

<h1 align="center">Rust Skeleton</h1>

<p align="center">
  <strong>用 Vue 构建界面，用 Rust 处理本地任务，打包成一个 Windows 桌面应用。</strong>
</p>

<p align="center">
  <a href="https://github.com/mkktop/rust-skeleton/actions/workflows/windows.yml"><img src="https://github.com/mkktop/rust-skeleton/actions/workflows/windows.yml/badge.svg?branch=main" alt="Windows CI"></a>
  <a href="src-tauri/Cargo.toml"><img src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&amp;logoColor=white" alt="Tauri 2"></a>
  <a href="frontend/package.json"><img src="https://img.shields.io/badge/Vue-3-42B883?logo=vuedotjs&amp;logoColor=white" alt="Vue 3"></a>
  <a href="frontend/tsconfig.json"><img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript 5"></a>
  <a href="Cargo.toml"><img src="https://img.shields.io/badge/Rust-2024-CE5B32?logo=rust&amp;logoColor=white" alt="Rust edition 2024"></a>
</p>

<p align="center">
  <b>简体中文</b> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#创建独立项目">创建独立项目</a> ·
  <a href="#桌面模块">桌面模块</a> ·
  <a href="docs/UI.md">界面组件</a> ·
  <a href="#开发指南">开发指南</a> ·
  <a href="#构建与发布">构建与发布</a> ·
  <a href="CHANGELOG.md">更新日志</a>
</p>

<p align="center">
  <a href="docs/images/text-stats.png"><img src="docs/images/text-stats.png" width="48%" alt="文本统计示例，实时显示字符数、行数和 UTF-8 字节数"></a>
  <a href="docs/images/file-tasks.png"><img src="docs/images/file-tasks.png" width="48%" alt="文件工作台，显示拖放区域、任务结果和 SQLite 历史记录"></a>
</p>

Rust Skeleton 是一个面向 **Windows x64** 的 Tauri 桌面应用模板，适合文件处理工具、常驻托盘的小程序和本地数据工作台。生成器会创建一份独立源码，应用有自己的标识、配置目录、版本号和更新地址，可以单独维护和发布。

- **按需选择桌面功能**。从单实例、窗口记忆等 13 个模块中选择需要的组合。关闭模块后，对应的系统命令和界面入口也会移除。
- **把耗时工作交给 Rust**。文件工作台演示了如何分块读取文件、报告进度、取消和重试任务。Vue 只接收文件信息和结果。
- **从本地打包到在线更新**。先生成 NSIS 安装包。需要在线更新时，接入 Tauri 签名和 Cloudflare R2，使用同一套脚本在本机或 GitHub Actions 发布。

## 快速开始

在 Windows 上准备 Git、Node.js 22.12+（含 npm）、Rust stable MSVC、Visual Studio C++ 生成工具和 WebView2。缺少组件时可参考 [Tauri 开发环境指南](https://v2.tauri.app/start/prerequisites/)。

```powershell
git clone https://github.com/mkktop/rust-skeleton.git
cd rust-skeleton
npm ci
npm run dev
```

开发版默认打开「新建项目」。要试用示例，切换到「文本统计」，把示例内容替换为 `你好 Rust`，应看到 **7 个字符、1 行、11 个 UTF-8 字节**。也可以把文本文件拖入窗口，点击「统计行数」，在「最近记录」查看结果。

只想调整界面时，按 `Ctrl+C` 结束桌面开发进程，再运行 `npm run web`。两种模式共用端口 `1420`。浏览器预览使用模拟数据，托盘、文件任务和更新需要在桌面窗口中验证。

## 创建独立项目

**桌面向导**　运行 `npm run dev`，在「新建项目」中完成四步。

1. 填写项目名、应用名称、标识和版本，选择父目录。向导会自动创建同名子目录。
2. 在「品牌外观」选择方形 PNG 或 SVG 图标，预览主题配色，填写启动页副标题或关闭启动页。生成后仍可[修改品牌设置](docs/BRANDING.md)。
3. 从精简、推荐或全部模块开始，按需调整。选择 SQLite 会同时启用后台任务和文件拖放。可选择保留文本统计示例。
4. 确认路径，按需启用 Git、填写 R2 公开更新目录或生成签名密钥。点击「生成项目」，复制启动命令，关闭模板开发程序释放端口，再在 PowerShell 中运行。

向导只生成本地源码，不自动安装依赖或发布。已有目录和密钥不会被覆盖。请单独备份 `$HOME/.tauri/<应用标识>.key` 和口令。向导仅在模板开发版开放，浏览器可预览布局，生成的新项目不包含向导和创建命令。

**命令行**

在模板根目录执行 `npm run create`，按提示填写应用信息。也可以直接使用参数。下面的命令在模板旁创建一个带托盘、文件队列和 SQLite 历史记录的批处理工具。

```powershell
npm run create -- --name batch-tools --product "批处理工具" --id com.example.batchtools --modules "tray,single-instance,sqlite,log-viewer" --git
cd ../batch-tools
npm run dev
```

生成器会安装依赖、构建前端并检查 Rust 编译。新项目默认移除文本统计示例，启动时显示设置页。请将 `com.example.batchtools` 换成自己的应用标识，并使用尚不存在的目标目录。

<details>
<summary><strong>生成器参数与默认值</strong></summary>

| 参数 | 说明 |
| --- | --- |
| `--name` | 项目名，使用小写字母、数字和连字符，以字母开头 |
| `--product` · `--id` | 窗口显示名称和唯一应用标识，分别默认为项目名和 `com.example.<项目名>` |
| `--version` · `--dir` | 初始版本和输出目录，分别默认为 `0.1.0` 和 `../<项目名>` |
| `--example` · `--icon` | 保留文本统计示例，或指定方形 PNG / SVG 图标。两项可独立使用 |
| `--accent` | 主题配色，可选 `indigo`（默认）、`ocean`、`jade`、`berry` 或十六进制色值，例如 `"#067967"` |
| `--tagline` · `--no-splash` | 设置启动页副标题，或关闭启动页 |
| `--modules` | 逗号分隔的模块名，或 `all`、`none`。显式指定时替换默认组合 |
| `--r2-url` · `--keygen` | 写入公开 HTTPS 更新目录。提供目录后可同时生成独立的签名密钥 |
| `--git` · `--skip-check` | 初始化本地 Git 仓库，或跳过依赖安装与编译检查 |

运行 `npm run create -- --help` 查看完整语法。创建失败时会保留现场，检查目标目录后再使用新路径重试。

</details>

## 桌面模块

模板本身开启全部模块，方便试用。生成的应用默认只启用 **单实例、窗口记忆和日志查看器**。在新项目的 [Cargo.toml](src-tauri/Cargo.toml) 中修改 `[features]` 下的 `default` 列表，重新构建即可调整。

| 场景 | Cargo feature | 功能 |
| --- | --- | --- |
| 窗口管理 | `single-instance` · `window-state` | 再次启动时唤起已有窗口，恢复位置、大小和最大化状态 |
| 常驻工具 | `tray` · `autostart` · `shortcut` | 隐藏到托盘、登录启动、全局快捷键唤起 |
| 文件处理 | `drop-files` · `tasks` | 拖放或选择文件，排队处理，查看进度、取消和重试 |
| 任务结果 | `notifications` · `sqlite` | 任务完成通知，在本机保留最近 50 条成功记录 |
| 故障排查 | `log-viewer` | 查看、筛选和刷新最近日志 |
| 设置备份 | `settings-transfer` | 通过系统文件对话框导入和导出 JSON 偏好 |
| 服务接入 | `http-client` · `credentials` | 测试 HTTPS 服务连接，使用 Windows 凭据管理器保存访问令牌 |

在「设置 → 常规 → 界面语言」切换简体中文和英文。服务地址、凭据管理、设置备份和数据库迁移详见[业务基础设施](docs/SERVICES.md)。

正式版异常退出后，下次启动会自动进入[安全模式](docs/RELIABILITY.md)。也可以用 `--safe-mode` 手动启动。在恢复页或「设置 → 更新与诊断 → 运行诊断」导出本地 JSON 报告，保留原设置。报告不包含原始日志和输入内容。

`sqlite` 自动启用 `tasks`，后者会启用 `drop-files`。即使选择 `--modules none`，应用仍保留主题、设置、日志写入和更新机制。详见[桌面模块说明](docs/DESKTOP.md)。

## 开发指南

前后端分目录开发，打包后随同一个应用运行。Vue 通过 Tauri 的 `invoke` 调用本地 Rust 命令，无需额外部署 HTTP 服务。

```mermaid
flowchart LR
    UI["Vue 页面"] --> API["TypeScript 接口"]
    API -->|invoke| CMD["Tauri 命令"]
    CMD --> CORE["app-core · 业务逻辑"]
    CMD --> OS["桌面集成 · 文件与系统服务"]
```

### 添加第一个业务页面

以「文本统计」为例，从 Rust 业务逻辑到 Vue 页面只需四步。

1. 在 [app-core](crates/app-core/src/text_stats.rs) 编写业务函数与单元测试。核心库可以单独执行 `cargo test -p app-core`。
2. 在 [commands](src-tauri/src/commands/text_stats.rs) 校验输入并转换返回值，在 [lib.rs](src-tauri/src/lib.rs) 注册命令。示例将输入限制为 1 MiB。
3. 在 [api.ts](frontend/src/features/text_stats/api.ts) 封装调用，让 [Vue 页面](frontend/src/features/text_stats/TextStats.vue) 使用类型明确的结果。
4. 在 [pages.ts](frontend/src/app/pages.ts) 注册标题、图标和组件。应用框架自动显示页面标题。第一项是启动页，列表为空时打开设置。

新项目自带[通用界面组件](docs/UI.md)。可以从可筛选的分页表格示例开始，复用表单、开关、确认框、右键菜单和操作提示。上方截图使用集成测试中的示例数据。

更多设计细节见[架构与目录说明](ARCHITECTURE.md)。如果要开发批处理工具，可以从 [file_scan.rs](crates/app-core/src/file_scan.rs) 替换逐块处理逻辑，复用[任务队列](src-tauri/src/files.rs)。

<details>
<summary><strong>设置、日志和本地数据</strong></summary>

- 设置页可切换浅色、深色或跟随系统，查看配置文件与日志目录的实际路径。浏览器预览使用独立的 `localStorage`。
- 桌面偏好保存在 `settings.json`。文件损坏时先使用默认值，首次保存前备份为 `settings-*.bak`。遇到未知配置版本时暂停写入。
- 日志按天轮换，最多保留 7 个文件。避免记录输入正文、签名私钥或访问凭据。
- SQLite 保存任务摘要。关闭应用会结束未完成的任务，重启后不会自动恢复队列。

</details>

## 构建与发布

| 目标 | 命令 | 结果 |
| --- | --- | --- |
| 本地试装 | `npm run build` | 生成普通 NSIS 安装包，位于 `target/release/bundle/nsis/` |
| 预览发布 | `npm run release:plan` | 查看应用、版本和更新说明，无需密钥 |
| 签名打包 | `npm run release` | 检查、构建并验证当前版本，产物位于 `target/updates/<版本>/` |
| 复验产物 | `npm run release:verify` | 用公钥验证安装包、版本及本机下载流程 |
| 发布到 R2 | `npm run release:publish` | 上传已验签的安装包，公网回读通过后切换更新清单 |

普通构建未绑定更新源。希望首批用户日后能在应用内升级，请先完成 [R2 与签名配置](docs/R2-UPDATES.md)，再分发签名版本。**私钥和 R2 写入凭据只保存在发布机或 CI 密钥管理中。** Tauri 更新签名与 Windows Authenticode 代码签名各自独立。

下一次发布时，可以先预览补丁版本，再同步版本号和 [CHANGELOG.md](CHANGELOG.md)。以下命令只在本地操作。

```powershell
npm run release:plan -- patch --notes "修复任务重试时的进度显示"
npm run release -- patch --notes "修复任务重试时的进度显示"
```

[Windows CI](.github/workflows/windows.yml) 检查分支和拉取请求。[签名工作流](.github/workflows/release.yml) 校验 `vX.Y.Z` 标签，默认只归档签名包。自动上传、失败重试和跨版本验收见[发布指南](docs/RELEASE.md)。

## 参与开发

建议在提交拉取请求前运行以下检查。修改生成器时，也请用新生成的应用验证改动。

```powershell
npm run test:create
npm run test:release
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
npm run build:web
```

修改界面后，在装有 Microsoft Edge 的 Windows 电脑上运行 `npm ci --prefix tests/ui` 和 `npm test --prefix tests/ui`。模板的 Windows CI 也会运行这些测试。测试使用前端构建产物，模拟桌面命令，覆盖深浅主题、三种窗口尺寸、分页、菜单、设置、安全模式和异常上报。

在 [Issues](https://github.com/mkktop/rust-skeleton/issues) 报告问题时，请附上 Windows 版本、启用的模块、复现步骤和已脱敏的错误信息。当前签名发布目标为 Windows x64，macOS 和 Linux 尚未完成打包与更新验证。
