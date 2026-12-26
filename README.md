# Rust Skeleton

一个 Windows 优先的桌面应用模板，采用 Tauri 2、Vue 3、TypeScript 和 Rust。可以[创建独立项目](#创建独立项目)，选择[桌面模块](docs/DESKTOP.md)，通过 [R2 发布更新](docs/R2-UPDATES.md)。模块划分见[架构设计](ARCHITECTURE.md)。

## 启动

Windows 开发环境需安装 Rust stable MSVC、Visual Studio C++ 生成工具、WebView2 和 Node.js 22.12+（含 npm）。详见 [Tauri 环境准备](https://v2.tauri.app/start/prerequisites/)。

在项目根目录执行以下命令。

```powershell
npm ci
npm run dev
```

开发模式使用本机端口 1420，自动启动 Vite 和桌面窗口。使用 `Ctrl+C` 停止。打包后前端资源随应用分发，无需启动开发服务器。

| 命令 | 用途 |
| --- | --- |
| `npm run web` | 单独预览前端，使用开发环境模拟数据。与桌面开发模式共用端口，二选一 |
| `cargo test -p app-core` | 仅测试业务核心，无需图形界面或 Node.js |
| `cargo test --workspace --locked` | 测试核心逻辑、命令边界、配置和升级来源约束 |
| `npm run test:release` | 检查版本变更、日志归档、失败回退和模拟 R2 发布 |
| `cargo fmt --all --check` | 检查 Rust 格式 |
| `cargo clippy --workspace --all-targets -- -D warnings` | 检查 Rust 代码 |
| `npm run build:web` | 前端类型检查并生成静态资源 |
| `npm run build` | 构建 Windows 程序和 NSIS 安装包，输出到 `target/release/` 和 `target/release/bundle/nsis/` |

## 自动构建与 Cloudflare R2 更新

在 [自动发布指南](docs/RELEASE.md) 查看完整命令与 GitHub Actions 配置。先运行第一条命令预览，预览无需密钥。按 [R2 配置指南](docs/R2-UPDATES.md) 设置更新地址、公钥和签名私钥后，再执行第二条命令。

```powershell
npm run release:plan -- patch --notes "修复设置保存问题"
npm run release -- patch --notes "修复设置保存问题"
```

发布命令会同步版本和更新日志，运行检查，生成签名安装包并在本地验签。首次使用当前版本时执行 `npm run release`。默认不上传，配置 R2 写入凭据后可执行 `npm run release:publish` 上线。普通 `npm run build` 不绑定更新源，首次分发请使用签名版本。

## 设置与日志

- 在左下角打开设置，选择跟随系统、浅色或深色，也可以收起侧边栏。窗口宽度不超过 760 像素时自动隐藏导航文字，恢复宽度后沿用已保存的偏好。
- 桌面版在首次修改后将偏好写入应用配置目录下的 `settings.json`。设置页显示实际路径。浏览器预览使用独立的 localStorage。文本草稿只在切换页面时保留，关闭程序后清空。
- 配置损坏时使用默认值，首次保存前在同一目录备份为 `settings-*.bak`。遇到无法识别的版本会暂停保存，修复后可重新加载。恢复默认设置会重置应用内偏好，系统登录启动项单独管理。
- 日志由 tracing 写入应用日志目录，按天轮换，最多保留 7 个文件。记录启动、设置变更和读取或写入异常。请勿将业务输入或凭据写入日志。

## 替换示例

1. 在 [app-core](crates/app-core/src/lib.rs) 中实现自己的业务模块和单元测试。
2. 在 [commands](src-tauri/src/commands/) 中定义命令输入、返回值和错误，在 [lib.rs](src-tauri/src/lib.rs) 注册。默认不授予前端额外的文件或系统插件权限。
3. 参考 [text_stats](frontend/src/features/text_stats/) 编写页面与 API，在 [pages.ts](frontend/src/app/pages.ts) 中注册标题、组件和图标路径。首项是启动页，列表为空时打开设置。浏览器模拟逻辑只在开发时使用，最终使用桌面窗口验证真实命令。
4. 移除旧示例的页面、命令和核心模块及其注册项。运行上面的测试和构建命令。

示例限制为 1 MiB UTF-8 文本。字符数按 Unicode 标量值统计，行数采用 Rust 的 `str::lines()`。浏览器文本框会将 Windows 换行规范为 LF，因此粘贴后的字符和字节数可能与磁盘文件不同。

## 创建独立项目

先在模板根目录执行 `npm ci`，再运行 `npm run create` 逐项填写。也可直接传入参数。

```powershell
npm run create -- --name mkk-tools --product "MKK 工具箱" --id com.mkk.tools --version 0.1.0 --dir ../mkk-tools --git
```

请使用尚不存在的目录。默认创建空业务项目，生成图标，安装依赖，检查前端构建及 Rust 编译。进入新目录后运行 `npm run dev`。应用配置及日志目录由应用标识决定，首次使用时创建。创建失败时保留目录以便排查，已有文件不会被覆盖。

- `--example` 保留示例。可用 `--icon 路径` 提供方形 PNG 或 SVG。
- `--modules all` 启用全部十项桌面能力，`--modules none` 不启用任何可选模块。新项目默认选择 `single-instance,window-state,log-viewer`。模块选择可在生成后修改，详见[模块说明](docs/DESKTOP.md)。
- `--r2-url https://updates.example.com/mkk-tools/` 将公开更新目录写入新项目的 `release.json`。可追加 `--keygen` 交互生成项目独立的签名密钥，私钥位于用户目录的 `.tauri/<应用标识>.key`，仅公钥写入项目。发布仍需提供签名私钥和口令。环境变量优先于文件配置。
- `--git` 只初始化本地仓库。`--skip-check` 跳过依赖安装与编译。模板回归测试用 `npm run test:create`。
- 应用和模板都包含 Windows GitHub Actions 检查与普通安装包构建。普通检查无需密钥。独立的签名工作流按版本标签运行，上传 R2 需显式启用。

例如，创建包含托盘、单实例、文件队列和 SQLite 历史的应用。选择 sqlite 会自动启用 tasks 和 drop-files。

```powershell
npm run create -- --name batch-tools --product "批处理工具" --id com.mkk.batch --modules "tray,single-instance,sqlite,log-viewer"
```
