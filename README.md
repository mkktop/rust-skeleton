<p align="center">
  <img src="src-tauri/icons/128x128.png" width="80" height="80" alt="">
</p>

<h1 align="center">Rust Skeleton</h1>

<p align="center">
  <strong>用 Tauri、Vue 和 Rust 创建 Windows 和 macOS 桌面应用。</strong>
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

用桌面向导或命令行生成面向 **Windows x64、macOS Apple Silicon 和 Intel** 的独立应用。从 24 个可选模块中选出需要的功能，设置图标、主题和启动页。生成的项目有自己的源码、应用标识、入口和依赖清单，可以独立维护。

<p align="center">
  <a href="docs/images/wizard.png"><img src="docs/images/wizard.png" width="760" alt="新建项目向导的品牌外观页，左侧选择图标和主题色，右侧实时预览批处理工具的启动页"></a>
</p>

**使用边界**　当前保留全部权利，公开可见不代表已授予使用或分发许可。详见 [LICENSE](LICENSE)。

## 快速开始

在 macOS 上准备 Xcode 命令行工具、Git、Node.js 22.12+（含 npm）和 Rust stable 1.94+。正式签名和公证还需要 Xcode 和 Apple Developer 账号。

在 Windows 上准备 Git、Node.js 22.12+（含 npm）、Rust stable MSVC 1.94+、Visual Studio C++ 生成工具和 WebView2。缺少组件时请参阅 [Tauri 开发环境指南](https://v2.tauri.app/start/prerequisites/)。

在 PowerShell 中下载模板并安装依赖。

```powershell
git clone https://github.com/mkktop/rust-skeleton.git
cd rust-skeleton
npm ci
```

- **想先看界面**，运行 `npm run dev` 打开[桌面向导](#桌面向导)，也可以直接试用[内置示例](#内置示例)。
- **想直接生成项目**，在当前目录运行 `npm run create`，按提示填写，或复制下方的[命令行示例](#命令行)。
- **只想改前端**，运行 `npm run web`。浏览器预览与桌面开发共用端口 `1420`，切换前请先停止当前进程。浏览器使用模拟数据，创建项目、托盘、文件任务和更新需要在桌面端验证。

> 创建项目、开发和本地打包都不需要 Cloudflare 账户或签名密钥。[在线更新](#构建与发布)可以等到应用准备分发时再配置。

## 创建独立项目

### 桌面向导

在模板目录运行 `npm run dev`，打开「新建项目」。

1. **基本信息**　填写项目名、显示名称、唯一应用标识和版本。选择父目录，向导会在其中新建项目文件夹。
2. **品牌外观**　选择方形 PNG 或 SVG，预览配色和启动页。生成后仍可[修改图标和主题](docs/BRANDING.md)。
3. **功能模块**　可选精简、推荐、全部或四种应用场景，再搜索模块、查看依赖并选择启动首页。想参考完整的 Rust 与 Vue 调用示例，可以勾选保留「文本统计」。
4. **生成配置**　核对路径，按需初始化 Git。可选择 GitHub Releases、R2 和自定义 HTTPS 目录，暂时不用在线更新时留空，点击「生成项目」。

向导只生成源码。复制结果页的启动命令，在模板终端按 `Ctrl+C` 停止开发进程，再粘贴运行。假设新项目与模板同级，名为 `batch-tools`，从模板目录启动它的命令如下。

```powershell
cd ../batch-tools
npm ci
npm run dev
```

### 命令行

已用向导创建项目？直接跳到[开发指南](#开发指南)。如果更习惯命令行，请在模板根目录执行以下示例。将 `com.example.batchtools` 换成自己的应用标识，并确保同级目录中没有 `batch-tools`。

```powershell
npm run create -- --name batch-tools --product "批处理工具" --id com.example.batchtools --accent jade --modules "tray,single-instance,sqlite,log-viewer" --git
cd ../batch-tools
npm run dev
```

命令行默认安装依赖、构建前端并检查 Rust 编译。上例生成一个带托盘、单实例和日志查看器的应用。选择 `sqlite` 会自动启用后台任务和文件拖放，启动后打开「文件工作台」即可处理文件。

**在按需和完整模式下，没有业务页时，默认打开概览或任务中心。** 新项目默认移除文本统计示例和创建向导。注册[第一个业务页面](#添加第一个业务页面)后，它就会成为启动页。想保留文本统计示例，可在创建命令中加 `--example`。

<details>
<summary><strong>生成器参数与默认值</strong></summary>

| 参数 | 说明 |
| --- | --- |
| `--name` | 项目名，使用小写字母、数字和连字符，以字母开头 |
| `--product` · `--id` | 窗口显示名称和唯一应用标识，分别默认为项目名和 `com.example.<项目名>` |
| `--version` · `--dir` | 初始版本和输出目录，分别默认为 `0.1.0` 和 `../<项目名>` |
| `--example` · `--icon` | 保留文本统计示例，或指定方形 PNG / SVG 图标。两项可独立使用 |
| `--accent` | 主题配色，可选 `blue`（默认）、`indigo`、`ocean`、`jade`、`berry` 或十六进制色值，例如 `"#067967"` |
| `--tagline` · `--no-splash` | 设置启动页副标题，或关闭启动页 |
| `--mode` | 生成范围，可选 `minimal`、`selected`（默认）、`full` |
| `--modules` | 逗号分隔的模块名，或 `all`、`none`。显式指定时替换默认组合 |
| `--github-repo` · `--r2-url` · `--static-url` | 配置公开 GitHub 仓库、R2 目录或自定义 HTTPS 更新源。可同时使用 |
| `--platform` | `windows`、`macos` 或 `both`，默认按开发机选择，macOS 包含两种架构 |
| `--primary` · `--keygen` | 设置首选来源，按需生成独立签名密钥 |
| `--git` · `--skip-check` | 初始化本地 Git 仓库，或跳过依赖安装与编译检查 |

运行 `npm run create -- --help` 查看完整语法。生成器不会覆盖已有目录或密钥。若启用密钥生成，请分别备份 `$HOME/.tauri/<应用标识>.key` 和口令。

</details>

## 内置示例

在模板目录运行 `npm run dev`，可以直接试用两个示例。以下截图使用界面测试数据。

<p align="center">
  <a href="docs/images/text-stats.png"><img src="docs/images/text-stats.png" width="48%" alt="文本统计示例，实时显示字符数、行数和 UTF-8 字节数"></a>
  <a href="docs/images/file-tasks.png"><img src="docs/images/file-tasks.png" width="48%" alt="文件工作台，显示拖放区域、任务结果和 SQLite 历史记录"></a>
</p>

- **文本统计**　输入 `你好 Rust`，应看到 7 个字符、1 行、11 个 UTF-8 字节。适合了解 Vue 如何调用 Rust 命令。
- **文件工作台**　拖入文本文件，点击「统计行数」。Rust 分块读取文件，界面显示进度，可取消或重试。处理成功后在「最近记录」查看结果。

## 桌面模块

模板开发版启用全部 24 个模块。在向导第三步或命令行中选择生成模式。

| 生成模式 | 创建命令 | 项目内容 |
| --- | --- | --- |
| 极简 | `npm run create -- --name tiny --mode minimal` | 单个 Vue 页面和 Tauri 窗口，无路由、设置、日志、更新、示例或发布工具 |
| 按需 | `npm run create -- --name desk --modules tray,sqlite` | 应用框架、所选模块与必要依赖。默认推荐单实例、窗口记忆、日志查看和设置持久化 |
| 完整 | `npm run create -- --name lab --mode full` | 保留全部模块和发布工具，默认启用全部。用 `--modules` 调整默认启用项 |

单独使用 `--modules none` 即可生成极简窗口。要保留应用框架，使用 `--mode selected --modules none`。配置更新地址会自动启用 `updater`。极简模式不接受示例和更新源。

生成器会写入项目专属的 `AGENTS.md` 和 `template.json`。在模板仓库运行 `npm run modules -- ../desk add downloads` 预览变更，追加 `--apply` 执行。移除模块使用 `remove`，详见[模块管理与冲突处理](docs/MODULES.md)。

| 场景 | Cargo feature | 功能 |
| --- | --- | --- |
| 基础功能 | `settings` · `logging` · `diagnostics` · `updater` | 设置持久化、文件日志、诊断与安全模式、签名在线更新 |
| 文件与下载 | `file-tools` · `downloads` | 递归选择、批量复制、并发限速与断点续传 |
| 设备与消息 | `serial` · `websocket` | 串口文本与十六进制收发、WSS 心跳和自动重连 |
| 应用体验 | `cache` · `multi-window` · `onboarding` | 本地缓存、任务辅助窗口和首次引导 |
| 窗口管理 | `single-instance` · `window-state` | 再次启动时唤起已有窗口，恢复位置、大小和最大化状态 |
| 常驻工具 | `tray` · `autostart` · `shortcut` | 隐藏到托盘、登录启动、全局快捷键唤起 |
| 文件处理 | `drop-files` · `tasks` | 拖放或选择文件，排队处理，查看进度、取消和重试 |
| 任务结果 | `notifications` · `sqlite` | 任务完成通知，在本机保留最近 50 条成功记录 |
| 故障排查 | `log-viewer` | 按级别和关键词筛选最近日志，复制单条或全部匹配结果 |
| 设置备份 | `settings-transfer` | 通过系统文件对话框导入和导出 JSON 偏好 |
| 服务接入 | `http-client` · `credentials` | 测试 HTTPS 服务连接，使用 Windows 凭据管理器或 macOS 钥匙串保存访问令牌 |

在「设置 → 常规 → 界面语言」切换简体中文和英文。服务地址、凭据管理、设置备份和数据库迁移详见[业务基础设施](docs/SERVICES.md)。

启用 `diagnostics` 后，正式版异常退出时，下次启动会自动进入[安全模式](docs/RELIABILITY.md)。也可以用 `--safe-mode` 手动启动。在恢复页或「设置 → 更新与诊断 → 运行诊断」导出本地 JSON 报告，保留原设置。报告不包含原始日志和输入内容。

`sqlite` 自动启用 `tasks`，后者会启用 `drop-files`。详见[桌面模块说明](docs/DESKTOP.md)。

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

在生成项目中运行 `npm run add -- page reports 报表 Reports`，即可注册前端页面、Rust 命令和核心库测试。修改 Rust 类型后运行 `npm run contracts` 和 `npm run check`。更多用法见[模块、通信与模板升级指南](docs/MODULES.md)。

以「文本统计」为例，从 Rust 业务逻辑到 Vue 页面只需四步。

1. 在 [app-core](crates/app-core/src/text_stats.rs) 编写业务函数与单元测试。核心库可以单独执行 `cargo test -p app-core`。
2. 在 [commands](src-tauri/src/commands/text_stats.rs) 校验输入并转换返回值，在 [lib.rs](src-tauri/src/lib.rs) 注册命令。示例将输入限制为 1 MiB。
3. 在 [api.ts](frontend/src/features/text_stats/api.ts) 封装调用，让 [Vue 页面](frontend/src/features/text_stats/TextStats.vue) 使用类型明确的结果。
4. 在 [pages.ts](frontend/src/app/pages.ts) 注册标题、图标和组件。应用框架自动显示页面标题。第一项是启动页，列表为空时打开概览或任务中心。

新项目自带[通用界面组件](docs/UI.md)。可以从可筛选的分页表格示例开始，复用表单、开关、确认框、右键菜单和操作提示。

更多设计细节见[架构与目录说明](ARCHITECTURE.md)。如果要开发批处理工具，可以从 [file_scan.rs](crates/app-core/src/file_scan.rs) 替换逐块处理逻辑，复用[任务队列](src-tauri/src/files.rs)。

<details>
<summary><strong>设置、日志和本地数据</strong></summary>

- 按 `Ctrl+K` 搜索页面或切换主题。设置中的「配色与布局」可调整导航方式、间距、圆角和命令快捷键。详情见[界面指南](docs/UI.md)。
- 设置页可切换浅色、深色或跟随系统，查看配置文件与日志目录的实际路径。浏览器预览使用独立的 `localStorage`。
- 桌面偏好保存在 `settings.json`。文件损坏时先使用默认值，首次保存前备份为 `settings-*.bak`。遇到未知配置版本时暂停写入。
- 日志按天轮换，最多保留 7 个文件。避免记录输入正文、签名私钥或访问凭据。
- SQLite 保存任务摘要。关闭应用会结束未完成的任务，重启后不会自动恢复队列。

</details>

## 构建与发布

在生成的项目根目录运行命令。**只需本地安装包时，执行 `npm run build` 即可。** 普通安装包未绑定更新源。下文的签名发布命令需要启用 `updater`。

| 目标 | 命令 | 结果 |
| --- | --- | --- |
| 本地试装 | `npm run build` | 在 `target/release/bundle/` 生成 Windows NSIS 或 macOS 的 .app 和 .dmg |
| 预览发布 | `npm run release:plan` | 查看应用、版本和更新说明，无需密钥 |
| 签名打包 | `npm run release` | 检查、构建并验证当前版本，产物位于 `target/updates/<版本>/` |
| 复验产物 | `npm run release:verify` | 用公钥验证安装包、版本及本机下载流程 |
| 发布到 GitHub Releases | `npm run release:publish -- --provider github` | 校验版本标签，上传草稿并核对附件，Beta 标为预发布 |
| 自有服务器 | `npm run release:publish -- --provider custom` | 导出静态目录，供独立部署 |
| 发布到 R2 | `npm run release:publish -- --provider r2` | 上传已验签的安装包，公网回读通过后切换更新清单 |

需要在线更新时，在[发布指南](docs/RELEASE.md)中选择更新源、配置签名密钥和备用来源，再分发首个签名安装包。普通安装包的用户需要手动安装一次签名版本。**私钥和 R2 写入凭据只保存在发布机或 CI 密钥管理中。** Tauri 更新签名独立于 Windows Authenticode 和 Apple Developer ID 签名。macOS 发布需先配置 Apple 证书和公证凭据，再汇总两种架构的产物。

首次发布前，用两个版本在测试机上验证下载、安装和设置保留。以下命令先预览补丁版本，再更新版本号和 [CHANGELOG.md](CHANGELOG.md)，最后在本地构建签名包。上传需要单独执行 `npm run release:publish`。

```powershell
npm run release:plan -- patch --notes "修复任务重试时的进度显示"
npm run release -- patch --notes "修复任务重试时的进度显示"
```

从 [macOS CI](.github/workflows/macos.yml) 的 Artifacts 下载 Apple Silicon 或 Intel 测试包。使用临时签名，未公证，保留 14 天。另支持手动从 Intel Mac 交叉编译 ARM64 测试包，见[测试包说明](docs/RELEASE.md#下载-macos-测试包)。

[Windows CI](.github/workflows/windows.yml) 和 [macOS CI](.github/workflows/macos.yml) 检查分支和拉取请求。[签名工作流](.github/workflows/release.yml) 校验 `vX.Y.Z` 或 `vX.Y.Z-beta.N` 标签，默认只归档签名包。自动上传、失败重试和跨版本验收见[发布指南](docs/RELEASE.md)。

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

运行 `npm run test:unit` 检查模块依赖、预设、配色、缓存和串口数据转换。修改界面后，在装有 Microsoft Edge 的 Windows 电脑上运行 `npm ci --prefix tests/ui` 和 `npm test --prefix tests/ui`。模板的 Windows CI 也会运行这些测试。测试使用前端构建产物，模拟桌面命令，覆盖深浅主题、三种窗口尺寸、分页、菜单、设置、安全模式和异常上报。

在 [Issues](https://github.com/mkktop/rust-skeleton/issues) 报告问题时，请附上操作系统版本和处理器架构、启用的模块、复现步骤和已脱敏的错误信息。Linux 尚未完成打包与更新验证。
