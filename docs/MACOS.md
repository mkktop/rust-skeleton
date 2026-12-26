# Apple Silicon Mac 开发与打包

目标为 M 系列芯片、macOS 14 及以上版本。请在原生 arm64 终端中开发，使用 Xcode Command Line Tools、Git、Node.js 22.12+（含 npm）和 Rust stable。首次安装开发工具可运行 `xcode-select --install`。

## 启动

在项目根目录打开终端。前三行应分别显示 `arm64`、`arm64` 和 `host: aarch64-apple-darwin`。如果显示 x86_64，请检查是否使用了 Rosetta 或 Intel 版工具链。

```sh
uname -m
node -p process.arch
rustc -vV | grep host
npm ci
npm run dev
```

模板开发版提供「新建项目」向导。生成后复制启动命令，在原终端按 Ctrl+C 释放端口 1420，再执行复制的命令。也可运行 `npm run create`。跨系统开发请在每台机器分别运行 `npm ci`，不要复制 `node_modules` 或 `target`。

## 原生打包

在 Mac 上执行 `npm run build`。Tauri 自动合并 [macOS 配置](../src-tauri/tauri.macos.conf.json)，生成以下产物。

- `target/release/bundle/macos/*.app` 是应用本体，使用 `src-tauri/icons/icon.icns`。
- `target/release/bundle/dmg/*.dmg` 用于首次安装。打开磁盘映像，将应用拖入「应用程序」后运行。测试升级前请退出磁盘映像中的实例。

[CI](../.github/workflows/macos.yml) 在 ARM64 运行器上执行测试、构建并检查架构、签名和磁盘映像。下载产物名为 `macos-arm64-dmg`。CI 和本地默认采用临时签名（ad hoc），供开发验证，下载到其他电脑时可能被 Gatekeeper 拦截。

如果 GitHub 的 ARM64 运行器排队超时，可手动运行该工作流并勾选 `cross`，或在推送的最后一条提交信息中加入 `[mac-cross]`。备用流程使用 Intel Mac 编译相同的 ARM64 目标，检查应用架构、签名和 DMG。单元测试在宿主机上运行，原生更新验签步骤留给 ARM64 运行器。交叉构建不能替代 M 系列真机运行测试。

## 发布和应用内更新

公开分发前请按 [Tauri 的 Apple 签名与公证指南](https://v2.tauri.app/distribute/sign/macos/) 将 macOS 配置中的 `signingIdentity` 从 `-` 改成自己的 Developer ID Application 身份，配置公证凭据并验证分发包。Apple 代码签名与 Tauri 更新签名用途不同，二者分别配置。

可选的 [R2 更新](R2-UPDATES.md) 沿用同一应用的公开根目录。脚本自动在根目录下加上 `darwin-aarch64/`，无需手动拼接。Windows 使用原来的 `latest.json`，Mac 使用 `darwin-aarch64/latest.json`。只有 `release:publish` 或显式指定 `--publish` 才会上传。

1. 在生成的项目中配置 `release.json` 的 `baseUrl` 和 `pubkey`。在本机安全设置 `TAURI_SIGNING_PRIVATE_KEY` 和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。请勿将私钥、口令或写入凭据提交到仓库。
2. 在原生 Apple Silicon Mac 上运行 `npm run release:plan` 和 `npm run release`。第一次分发使用这次构建的 DMG。后续更新使用 `target/updates/<版本>/darwin-aarch64.app.tar.gz`，归档内包含完整的签名应用。使用 `npm run release:verify` 复验。
3. 确认需要发布后再配置 R2 写入凭据，执行 `npm run release:publish`。对同一版本，Windows 和 Mac 从相同提交分别打包，版本号只升一次。现有标签发布工作流只发布 Windows，Mac 使用上述本机流程。

## 真机验收

- 启动已安装的应用，检查 Dock、菜单栏图标、隐藏和重新打开主窗口。测试快捷键前先确认系统未占用 Control + Shift + Space。
- 测试文件拖放、通知授权、登录启动和钥匙串的保存与删除。请使用测试令牌。
- 用两个版本测试更新。在旧版「设置 → 更新与诊断」下载并安装，重启后检查版本、设置与历史记录是否保留。CI 使用临时密钥和本地回环下载，不连接真实存储桶。
