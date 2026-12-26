# 用 Cloudflare R2 分发桌面更新

Windows x64 使用 NSIS，Apple Silicon Mac 使用完整的 `.app.tar.gz` 更新归档。使用 [Tauri 官方更新器](https://v2.tauri.app/plugin/updater/) 和 R2 静态清单。桌面端仅通过 HTTPS 读取公开文件，无需部署版本查询服务。对需要登录才能下载的应用，应另行设计授权下载流程。

## 1. 准备应用专属的发布位置

1. 在 Cloudflare 创建专用 R2 桶，绑定可公开读取的 [自定义域名](https://developers.cloudflare.com/r2/buckets/public-buckets/)。不要在同一公开桶中放私有文件。生产环境使用固定域名，避免依赖有限流的 r2.dev 测试域名。
2. 为每个应用分配独立目录，例如 `https://updates.example.com/my-tool/`。域名应直接映射到桶根目录，不能重定向或要求验证码。设置缓存规则绕过 `*/latest.json`。安装包按版本缓存。
3. 创建仅作用于该桶、权限为 **Object Read & Write** 的 [R2 S3 凭据](https://developers.cloudflare.com/r2/api/tokens/)。脚本使用默认管辖区的 S3 端点。发布机或 CI 保存访问密钥，客户端无需访问密钥。
4. 先确定应用名和唯一标识，之后各版本沿用相同的应用标识、安装方式、更新地址和签名密钥。

以下示例中 URL 的目录部分也是桶内对象的前缀。

```text
my-tool/
├─ latest.json
├─ releases/
│  ├─ 0.1.0/windows-x86_64-setup.exe
│  └─ 0.1.1/windows-x86_64-setup.exe
└─ darwin-aarch64/
   ├─ latest.json
   └─ releases/0.1.1/darwin-aarch64.app.tar.gz
```

两个平台填写相同的应用根目录。Mac 发布脚本会自动添加 `darwin-aarch64/`，两个平台独立验签、上传和切换清单。下文命令使用 Windows PowerShell，Mac 的准备与发布步骤见 [macOS 指南](MACOS.md)。

## 2. 首次生成签名密钥

如果通过项目生成器启用了 `--keygen`，可直接跳到第 3 步。此时私钥位于 `$HOME/.tauri/<应用标识>.key`，公钥和公开目录已写入项目根目录 `release.json`。第 3 步中可省略对应的公钥与目录环境变量，并将私钥路径替换为生成器显示的实际位置。环境变量会覆盖文件中的值。

在可信发布机的项目根目录运行一次。请设置密钥口令，把私钥和口令分别安全备份。每个独立项目使用独立的密钥。私钥丢失后，旧客户端无法验证新密钥签发的更新。

```powershell
npm ci
New-Item -ItemType Directory -Force -Path "$HOME/.tauri"
npm run tauri -- signer generate -w "$HOME/.tauri/my-tool.key"
```

不要将私钥、口令或 R2 写入凭据提交到仓库、上传到桶、设置为 VITE_ 前缀变量或放进聊天。Tauri 更新签名用于验证安装包，与 Windows Authenticode 代码签名各自独立。

## 3. 构建和验证

以下例子在 PowerShell 7 中以当前版本首次发布。请先在 `CHANGELOG.md` 补充该版本的说明。公开目录和公钥也可保存在根目录 `release.json` 的 `baseUrl` 和 `pubkey` 字段中。私钥环境变量支持本地文件路径或密钥文件内容。

```powershell
$env:UPDATE_BASE_URL = 'https://updates.example.com/my-tool/'
$env:TAURI_SIGNING_PUBLIC_KEY = (Get-Content -Raw "$HOME/.tauri/my-tool.key.pub").Trim()
$env:TAURI_SIGNING_PRIVATE_KEY = "$HOME/.tauri/my-tool.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = Read-Host '签名口令' -MaskInput
npm run release:plan
npm run release
```

后续发布可用 `npm run release -- patch --notes "修复设置保存问题"` 自动升版。详见[版本管理、自动构建和 GitHub Actions](RELEASE.md)。

脚本将更新地址和公钥写入临时构建配置，构建后使用 Tauri 签名工具将安装包与版本号绑定。`target/updates/<版本>/` 中的 `latest.json` 内含签名。脚本用本地回环地址模拟下载，并验证安装包或版本号被改动时更新器会拒绝安装。测试不运行安装程序。

## 4. 上传到 R2

保留前一步的 URL 和公钥，发布过程不需要签名私钥。下面命令会实际写入远程存储桶。

```powershell
Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY, Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
$env:R2_ACCOUNT_ID = Read-Host 'Cloudflare 账户 ID'
$env:R2_BUCKET = Read-Host 'R2 桶名'
$env:R2_ACCESS_KEY_ID = Read-Host 'R2 Access Key ID' -MaskInput
$env:R2_SECRET_ACCESS_KEY = Read-Host 'R2 Secret Access Key' -MaskInput
try {
  npm run release:publish
} finally {
  Remove-Item Env:R2_ACCESS_KEY_ID, Env:R2_SECRET_ACCESS_KEY -ErrorAction SilentlyContinue
}
```

脚本会再次验签，读取旧清单并拒绝同版本或降级。它先创建版本化安装包，再从公开域名下载并逐字节比对，最后用 [R2 条件写入](https://developers.cloudflare.com/r2/api/s3/api/) 切换清单。已有清单使用 ETag 条件，首次发布要求对象不存在。发布并发冲突时请先核对远程版本。

清单写入后还会从公网读取并核对。若提示写入成功但公网未确认，检查缓存后运行 `npm run release:verify -- --remote`。

如果安装包已上传但清单尚未写入，重新执行 `npm run release:publish`。脚本允许复用完全相同的包。重新构建造成字节变化时应提高版本号。需要回退业务改动时，将修复后的代码以新版本发布。

## 5. 客户端验收

- 首次把签名构建的安装包分发给用户。此前通过普通构建安装的客户端没有更新地址，需要手动安装一次正式版。
- 在测试机安装旧版，发布更高版本，在「设置 → 更新与诊断 → 应用更新」检查版本和更新说明。可开启启动检查，默认关闭。
- 点击下载，等待进度和签名验证通过，保存草稿后点击「退出并安装」。Windows 会关闭当前进程并启动安装程序。Mac 会替换已安装的应用并请求重启。重启后检查版本、原有偏好和再次检查的结果。
- 若没有看到更新，核对公网清单缓存、项目路径、版本和目标平台。签名错误时检查密钥与实际上传的包，保留签名及版本校验。
