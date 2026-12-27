# 桌面版本发布

在项目根目录执行 `npm ci`，安装 Rust stable、rustfmt 和 Clippy。Windows x64 使用 MSVC，macOS 使用 Xcode 和对应架构的原生工具链。首次签名请准备公开更新源和项目专属签名密钥。仅预览或整理版本时，无需签名密钥和 R2 账户。

## 平台和签名

创建向导和 `--platform windows|macos|both` 决定生成的 CI 工作流和 `desktop-targets.json` 中的发布范围。默认按开发机选择，模板仓库本身使用 `both`。每个正式发布任务只打包本机架构。macOS 目标包含 Apple Silicon 和 Intel 两项。执行 `npm run build` 可在当前系统试装，Mac 产物在 `target/release/bundle/macos/` 和 `target/release/bundle/dmg/`。

| 更新清单平台 | 在线更新文件 | 首次安装 |
| --- | --- | --- |
| `windows-x86_64` | `windows-x86_64-setup.exe` | 同一份 NSIS 安装包 |
| `darwin-aarch64` | `darwin-aarch64.app.tar.gz` | `darwin-aarch64.dmg` |
| `darwin-x86_64` | `darwin-x86_64.app.tar.gz` | `darwin-x86_64.dmg` |

macOS 用户从对应 DMG 把应用拖到「应用程序」再打开。更新时 Tauri 验证与版本绑定的签名，替换应用包后请求重启。钥匙串访问受系统授权控制。保持应用标识、开发者身份和更新公钥稳定。

### 下载 macOS 测试包

打开 GitHub Actions 的 **macOS** 工作流，在成功运行的 **Artifacts** 中下载 `macos-arm64-dmg`（Apple Silicon）或 `macos-x86_64-dmg`（Intel）。解压后打开 DMG。测试包保留 14 天，使用 ad hoc 签名，未公证，Gatekeeper 可能阻止启动。测试包没有在线更新地址。更新验签测试使用单独构建的应用和临时密钥。

ARM64 运行器排队时，可在 **macOS → Run workflow** 勾选 `cross`。Intel Mac 会交叉编译 `aarch64-apple-darwin`，检查应用架构、代码签名和磁盘映像，生成 `macos-arm64-cross-dmg`。这次运行的单元测试和钥匙串测试都在 Intel 上执行，跳过 ARM64 应用替换测试。普通推送和 PR 仍会执行两种架构的原生验证。交叉编译产物只供试装，正式签名流程使用原生运行器。

### Apple 生产签名和公证

macOS 发布需在 `signing` 环境配置以下 Secrets。本机发布使用对应的环境变量。Apple 开发者凭据与 Tauri 更新密钥分别管理。

| 名称 | 内容 |
| --- | --- |
| `APPLE_CERTIFICATE`、`APPLE_CERTIFICATE_PASSWORD` | 含私钥的 Developer ID Application 证书导出为 P12 后的 Base64 内容和导出口令。本机已在钥匙串安装证书时可省略这两项 |
| `APPLE_SIGNING_IDENTITY` | 钥匙串中的完整 `Developer ID Application: … (TEAMID)` 身份 |
| `APPLE_ID`、`APPLE_PASSWORD`、`APPLE_TEAM_ID` | Apple 账号、用于公证的 App 专用密码和团队 ID |

Tauri 启用强化运行时，签名并公证应用。脚本检查应用票据，提交 DMG 公证并装订票据，然后将 .app 归档并用 Tauri 独立签名。缺少生产签名身份或公证校验失败时停止。普通 macOS CI 用临时密钥、临时钥匙串和 ad hoc 签名测试打包、下载、验签和临时应用替换，不向 Apple 或发布源提交产物。

## 选择更新源

在创建向导最后一步填写一个或多个公开来源，或使用以下命令生成项目。只用 GitHub Releases 时不需要 Cloudflare 账户。

```powershell
npm run create -- --name desk-notes --github-repo my-org/desk-notes --keygen
```

已有项目可编辑根目录的 `release.json`，只保留实际使用的字段。例如将 GitHub 设为首选，同时配置两台镜像。

```json
{
  "github": "my-org/desk-notes",
  "baseUrl": "https://updates.example.org/notes/",
  "customUrl": "https://mirror.example.org/notes/",
  "primary": "github"
}
```

| 创建参数 | release.json | 环境变量 | 内容 |
| --- | --- | --- | --- |
| `--github-repo` | `github` | `UPDATE_GITHUB_REPOSITORY` | 公开仓库，格式为 `owner/repo` |
| `--r2-url` | `baseUrl` | `UPDATE_BASE_URL` | Cloudflare R2 公开 HTTPS 目录 |
| `--static-url` | `customUrl` | `UPDATE_STATIC_URL` | 自有 HTTPS 静态文件目录 |
| `--primary` | `primary` | `UPDATE_PRIMARY` | 首选来源，可填 `github`、`r2` 或 `custom` |

非空环境变量优先。首选之外，按 R2、GitHub、自定义目录的顺序使用已配置来源。只配置 `baseUrl` 的旧项目仍使用原来的 R2 路径。用 `npm run release:plan` 查看本次版本对应的清单地址。更新源在签名构建时写入应用，普通 `npm run build` 仍不启用在线更新。已有旧客户端需要通过原渠道安装一次包含新配置的签名版本。

每个应用使用独立签名密钥，见[生成密钥](R2-UPDATES.md#2-首次生成签名密钥)。公钥可写入 `release.json` 的 `pubkey`。不要在该文件里保存私钥、令牌、口令或带凭据的 URL。GitHub 更新仅支持公开附件，客户端不会携带 GitHub 访问令牌。

### GitHub Releases

1. 配置仓库名、公钥和下文列出的签名密钥。确保发布目标是当前仓库。应用版本、Git 标签和已推送的提交必须一致。
2. 使用下文的 GitHub Actions 发布，或在对应标签的各平台工作区分别执行 `npm run release:prepare`。本地发布进程需要具有目标仓库 Contents 写权限的 `GH_TOKEN`，执行 `npm run release:publish -- --provider github`。不需要将令牌写进项目。
3. 发布脚本拒绝同通道的同版本或旧版本。它先创建草稿，核对所有安装包、更新签名和统一清单的大小与 GitHub 返回的 SHA-256 摘要，再公开发布。若上传中断，可使用同一份归档重试。已有草稿内容冲突时先检查草稿，脚本不会覆盖附件。
4. 使用 `npm run release:verify -- --provider github --remote` 复核公网清单和安装包。公开后公网读回失败时，先检查缓存、仓库可见性和附件，无需重发同一版本。

### Stable 与 Beta

```powershell
npm run release:plan -- beta --notes "测试新的导出流程"
npm run release:version -- beta --notes "测试新的导出流程"
```

从 `1.2.3` 开始，`beta` 升到 `1.2.4-beta.1`，再次执行会增加测试序号。使用 `patch` 可从该测试版本转为 `1.2.4`。也可指定版本号，测试序号范围是 1 至 65535。标签需包含完整版本，例如 `v1.2.4-beta.1`。

在「设置 → 更新与诊断」中选择通道。首选项保留在此设备上。首次使用时正式版默认 Stable，测试版默认 Beta。切换会清除界面上的待安装版本，请重新检查。两个通道独立比较版本，切回 Stable 不会降级。

| 来源 | Stable | Beta |
| --- | --- | --- |
| GitHub | `releases/latest/download/latest.json` | 公开 API 最近 100 条 Release 中版本号最高的 `vX.Y.Z-beta.N` 预发布附件，不更改 Latest |
| R2 和自定义 HTTPS | `latest.json` 和 `releases/<版本>/<平台文件>` | 在相同结构前增加 `beta/` |

GitHub 安装包固定在同一仓库的 `releases/download/v<版本>/<平台文件>`。客户端核对应用标识、通道、版本和路径，GitHub 附件仅允许跳转到受支持的 GitHub 文件域名。R2 和自定义目录必须可直接访问。GitHub API 可能限流，可配置备用镜像。

### 镜像与自定义服务器

构建一次，向每个来源发布同一份已签名安装包。不同来源的清单各自指向自己的下载地址。先部署备用来源再发布主来源，可缩短镜像尚未就绪的时间。

```powershell
npm run release:publish -- --provider custom
npm run release:verify -- --provider custom --remote
npm run release:publish -- --provider r2
npm run release:publish -- --provider github
```

只执行已配置来源对应的命令。`custom` 将生成 `target/updates/<版本>/static/` 目录。将里面的版本化安装包部署到自有服务器，最后部署对应清单，再执行远程验证。此命令只负责导出，没有服务器写入权限。部署时保留旧安装包，禁用清单缓存。R2 的写入权限和设置见 [R2 指南](R2-UPDATES.md)。

客户端仅在请求不可用时尝试下一来源。正常响应且无需更新时停止检查。下载中断可从后续来源重新下载相同版本，仍用第一份有效清单中的签名验签。清单不匹配、跳转不可信、安装包过大或签名无效都会停止。安装包下载不设总时长限制，连续 20 秒收不到数据才会判定中断。安装前再次验签。安装包上限为 256 MiB。

## 本地发布

以当前版本 `0.1.0` 为例。先预览新版本和更新说明，再构建相同版本。

```powershell
npm run release:plan -- patch --notes "修复设置保存问题"
npm run release -- patch --notes "修复设置保存问题"
```

第二条命令将版本升到 `0.1.1`，依次跑发布脚本测试、Rust 格式检查、Clippy、工作区测试、前端类型检查与构建，生成本机安装包，签名后由 Tauri 更新器做本机下载和验签。首次分发若要使用当前版本，直接执行 `npm run release`。

跨平台发布时只升版一次。在各台构建机检出相同提交，使用同一组公开来源、更新密钥和版本说明，分别执行 `npm run release:prepare`。将对应版本的产物目录合并，保留 macOS 架构子目录，执行 `npm run release:verify`。发布脚本会检查所有已选平台并汇总为每个来源一份 `latest.json`。缺少任意目标或说明不一致时停止发布。

默认只在本地生成文件。检查安装包与更新说明后，用 `release:publish` 选择发布目标。使用 GitHub 时请先用 `release:version` 升版、提交并推送对应标签，再从同一提交打包。

| 命令 | 作用 |
| --- | --- |
| `npm run release:plan` | 显示当前应用、版本、说明和产物目录。可加版本参数，等效于发布命令加 `--dry-run` |
| `npm run release:version -- minor --notes "增加导出功能"` | 只更新版本和日志，并用 Cargo 检查锁文件，适合提交代码后由 CI 构建 |
| `npm run release:prepare` | 按当前版本构建、签名和验签，供已跑过测试的流水线使用 |
| `npm run release:verify` | 使用项目公钥检查已有发布目录，无需私钥和 R2 凭据 |
| `npm run release:publish` | 复验已有产物，默认发布到首选来源，也可使用 `--provider` 指定目标 |
| `npm run release:verify -- --remote` | 验证本地包，再从公网只读核对当前线上版本，无需 R2 凭据 |

## 版本号与更新日志

- 根目录 `Cargo.toml` 的 `[workspace.package]` 是应用和核心库的共同版本。Tauri 沿用此版本。支持 `patch`、`minor`、`major` 或更高的正式版本号，如 `1.2.0`。每段取值 0 到 65535，整体必须高于 `0.0.0`。
- 平时将用户可见的改动写在 `CHANGELOG.md` 的 `## [未发布]` 下。升版时脚本合并该段与 `--notes`，生成带 UTC 日期的版本段，清空未发布段并同步 `Cargo.lock` 中两个本地包的版本。没有说明时会停止。
- 省略版本参数时使用当前版本对应的日志段。此时 `--notes` 只覆盖本次构建的说明。未提供 `--notes` 时可用环境变量 `RELEASE_NOTES`。验证和上传沿用包内说明。
- 命令不会创建提交、打标签或推送。升版后一起提交 `Cargo.toml`、`Cargo.lock` 和 `CHANGELOG.md`。若已用 `release:version` 升版，后续构建省略版本参数，避免再次升版。

## GitHub Actions

普通分支、拉取请求和手动检查按平台运行 `windows.yml` 和 `macos.yml`，无需发布凭据。正式签名使用 [release.yml](../.github/workflows/release.yml)。在 GitHub 仓库的 Settings 中配置以下内容。

| 位置 | 名称和用途 |
| --- | --- |
| Actions 仓库变量 | `UPDATE_BASE_URL` 和 `TAURI_SIGNING_PUBLIC_KEY`。已提交包含 `baseUrl` 和 `pubkey` 的公开 `release.json` 时可省略。非空环境变量优先 |
| `signing` 环境的 Secrets | `TAURI_SIGNING_PRIVATE_KEY` 填写私钥文件内容，`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 填写口令 |
| `production` 环境的 Secrets | `R2_ACCOUNT_ID`、`R2_BUCKET`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY` |
| 可选的 Actions 仓库变量 | `R2_AUTO_PUBLISH` 设为 `true` 后，推送版本标签会自动上传到 R2。设置 `GH_RELEASE_AUTO_PUBLISH=true` 可自动发布到 GitHub Releases。两项可独立设置 |

建议保护 `v*` 标签，限制两个环境允许使用的标签，并为生产发布设置审批。详见 [GitHub Secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets) 和 [工作流语法](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)。

1. 用 `release:version` 整理版本，检查改动并提交。在对应提交上创建并推送与版本严格一致的标签，例如 `v0.1.1`。可先运行 `npm run release:plan -- --tag v0.1.1` 核对。
2. 默认只运行检查和签名。通过后保留各平台的 `signed-<平台>-<版本>` 构建产物 14 天。需要长期留档时另行备份整份产物。
3. 如需手动触发，选择 **Desktop signed release** 工作流并指定版本标签。勾选 `publish` 会上传到 R2，勾选 `publish_github` 会发布到 GitHub Releases。两者使用同一签名产物。若要上线之前已经验收的那一份包，下载该次产物，按下节恢复并执行 `release:publish`。
4. 上传任务在独立运行器中下载本次签名产物，用项目公钥重新验签后上传。仅 GitHub 发布任务申请 `contents: write`，使用工作流自带的令牌。上传任务无需签名私钥。

## 产物与故障恢复

默认目录为 `target/updates/<版本>/`。设置了 `CARGO_TARGET_DIR` 时使用 Cargo 的实际输出目录。Windows 文件直接放在版本目录，macOS 文件分别放在 `darwin-aarch64/` 和 `darwin-x86_64/` 子目录。每个平台包含对应的安装包、更新文件和 `.sig`、`latest.json`、公开配置 `updater.json`、`release-notes.md` 和 `SHA256SUMS`。恢复归档时切到相同版本的源码，将所有归档按原结构解压到版本目录，运行 `npm run release:verify`。

- **检查、打包或验签失败**。一体化发布命令捕获错误后会还原本次改写且未被继续编辑的版本文件。临时的 `.building-*` 目录不参与上传。进程被强制终止时，请核对三个版本文件再继续。
- **同版本目录已存在**。脚本拒绝覆盖。优先验签并复用已有包。若需要更改已发布的内容，升版后再构建。
- **安装包已上传，清单仍是旧版**。保留版本号和原始签名包，解决域名或网络问题后重试 `npm run release:publish`。相同路径仅接受字节完全相同的包。
- **清单已写入，公网核对失败**。先检查 CDN 缓存和域名映射，再运行 `npm run release:verify -- --remote`。若其他任务已发布更高版本，停止重试旧版。
- **需要撤回改动**。用更高版本发布修复。已安装客户端会拒绝降级。

本机验签测试会检查篡改安装包和版本号两种情况，在 Mac 上还会安装到临时应用包并验证代码签名。首次上线前还应在各平台的独立测试机上执行 [客户端验收](R2-UPDATES.md#5-客户端验收)。
