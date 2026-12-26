# 桌面版本发布

Windows 和 Mac 共用版本命令。下文以 Windows 为例。Apple Silicon 的应用打包、公证、升级归档与真机测试见 [macOS 指南](MACOS.md)。在同一提交上分别执行构建，避免为两个平台重复升版。

适用于 Windows x64 的 NSIS 安装包。在项目根目录执行 `npm ci`，安装 Rust stable MSVC、rustfmt 和 Clippy。首次签名请先按 [R2 配置指南](R2-UPDATES.md) 准备 HTTPS 目录和项目专属签名密钥。仅预览或整理版本时，无需签名密钥和 R2 账户。

## 本地发布

以当前版本 `0.1.0` 为例。先预览新版本和更新说明，再构建相同版本。

```powershell
npm run release:plan -- patch --notes "修复设置保存问题"
npm run release -- patch --notes "修复设置保存问题"
```

第二条命令将版本升到 `0.1.1`，依次跑发布脚本测试、Rust 格式检查、Clippy、工作区测试、前端类型检查与构建，生成 NSIS 安装包，签名后由 Tauri 更新器做本机下载和验签。首次分发若要使用当前版本，直接执行 `npm run release`。

默认只在本地生成文件。检查安装包与更新说明后，按 [上传到 R2](R2-UPDATES.md#4-上传到-r2) 配置写入凭据，执行 `npm run release:publish`。已经配置好所有凭据时，也可在构建命令末尾加 `--publish` 一次完成。两种方式选一种即可。

| 命令 | 作用 |
| --- | --- |
| `npm run release:plan` | 显示当前应用、版本、说明和产物目录。可加版本参数，等效于发布命令加 `--dry-run` |
| `npm run release:version -- minor --notes "增加导出功能"` | 只更新版本和日志，并用 Cargo 检查锁文件，适合提交代码后由 CI 构建 |
| `npm run release:prepare` | 按当前版本构建、签名和验签，供已跑过测试的流水线使用 |
| `npm run release:verify` | 使用项目公钥检查已有发布目录，无需私钥和 R2 凭据 |
| `npm run release:publish` | 重新验证已有产物，写入 R2，再从公网核对清单与安装包 |
| `npm run release:verify -- --remote` | 验证本地包，再从公网只读核对当前线上版本，无需 R2 凭据 |

## 版本号与更新日志

- 根目录 `Cargo.toml` 的 `[workspace.package]` 是应用和核心库的共同版本。Tauri 沿用此版本。支持 `patch`、`minor`、`major` 或更高的正式版本号，如 `1.2.0`。每段取值 0 到 65535，整体必须高于 `0.0.0`。
- 平时将用户可见的改动写在 `CHANGELOG.md` 的 `## [未发布]` 下。升版时脚本合并该段与 `--notes`，生成带 UTC 日期的版本段，清空未发布段并同步 `Cargo.lock` 中两个本地包的版本。没有说明时会停止。
- 省略版本参数时使用当前版本对应的日志段。此时 `--notes` 只覆盖本次构建的说明。未提供 `--notes` 时可用环境变量 `RELEASE_NOTES`。验证和上传沿用包内说明。
- 命令不会创建提交、打标签或推送。升版后一起提交 `Cargo.toml`、`Cargo.lock` 和 `CHANGELOG.md`。若已用 `release:version` 升版，后续构建省略版本参数，避免再次升版。

## GitHub Actions

普通分支、拉取请求和手动检查运行 [windows.yml](../.github/workflows/windows.yml)，生成普通安装包，无需发布凭据。正式签名使用 [release.yml](../.github/workflows/release.yml)。在 GitHub 仓库的 Settings 中配置以下内容。

| 位置 | 名称和用途 |
| --- | --- |
| Actions 仓库变量 | `UPDATE_BASE_URL` 和 `TAURI_SIGNING_PUBLIC_KEY`。已提交包含 `baseUrl` 和 `pubkey` 的公开 `release.json` 时可省略。非空环境变量优先 |
| `signing` 环境的 Secrets | `TAURI_SIGNING_PRIVATE_KEY` 填写私钥文件内容，`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 填写口令 |
| `production` 环境的 Secrets | `R2_ACCOUNT_ID`、`R2_BUCKET`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY` |
| 可选的 Actions 仓库变量 | `R2_AUTO_PUBLISH` 设为 `true` 后，推送版本标签会自动进入上传任务 |

建议保护 `v*` 标签，限制两个环境允许使用的标签，并为生产发布设置审批。详见 [GitHub Secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets) 和 [工作流语法](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)。

1. 用 `release:version` 整理版本，检查改动并提交。在对应提交上创建并推送与版本严格一致的标签，例如 `v0.1.1`。可先运行 `npm run release:plan -- --tag v0.1.1` 核对。
2. 默认只运行检查和签名。通过后保留名为 `windows-x64-0.1.1` 的构建产物 14 天。需要长期留档时另行备份整份产物。
3. 如需手动触发，选择 **Windows signed release** 工作流并指定版本标签。勾选 `publish` 会重新构建并上传。若要上线之前已经验收的那一份包，下载该次产物，按下节恢复并执行 `release:publish`。
4. 上传任务在独立运行器中下载本次签名产物，用项目公钥重新验签后才写入 R2。上传任务无需签名私钥，签名任务无需 R2 凭据。

## 产物与故障恢复

默认目录为 `target/updates/<版本>/`。设置了 `CARGO_TARGET_DIR` 时使用 Cargo 的实际输出目录。目录包含 `windows-x86_64-setup.exe`、对应的 `.sig`、`latest.json`、公开配置 `updater.json`、`release-notes.md` 和 `SHA256SUMS`。恢复归档时切到相同版本的源码，把这些文件直接放在版本目录下，运行 `npm run release:verify`。

- **检查、打包或验签失败**。一体化发布命令捕获错误后会还原本次改写且未被继续编辑的版本文件。临时的 `.building-*` 目录不参与上传。进程被强制终止时，请核对三个版本文件再继续。
- **同版本目录已存在**。脚本拒绝覆盖。优先验签并复用已有包。若需要更改已发布的内容，升版后再构建。
- **安装包已上传，清单仍是旧版**。保留版本号和原始签名包，解决域名或网络问题后重试 `npm run release:publish`。相同路径仅接受字节完全相同的包。
- **清单已写入，公网核对失败**。先检查 CDN 缓存和域名映射，再运行 `npm run release:verify -- --remote`。若其他任务已发布更高版本，停止重试旧版。
- **需要撤回改动**。用更高版本发布修复。已安装客户端会拒绝降级。

本机验签测试会检查篡改安装包和版本号两种情况，测试中不会运行安装程序。首次上线前还应在独立 Windows 测试机上执行 [客户端验收](R2-UPDATES.md#5-客户端验收)。
