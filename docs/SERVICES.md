# 业务基础设施

语言切换随应用提供。设置备份、HTTP 客户端和系统凭据管理可独立启用。修改 [src-tauri/Cargo.toml](../src-tauri/Cargo.toml) 的 `[features]` 后重新运行 `npm run dev`，确保开发进程使用新列表。

## 选择模块

| 功能 | 启用方式 | 入口 |
| --- | --- | --- |
| 简体中文、英文 | 内置 | 设置 → 常规 → 界面语言 |
| 备份或恢复应用偏好 | `settings-transfer` | 设置 → 数据与服务 → 偏好设置备份 |
| 令牌管理 | `credentials`，Windows 和 macOS | 设置 → 数据与服务 → 访问令牌 |
| 请求 JSON 服务 | `http-client` | 设置 → 数据与服务 → 服务连接 |
| SQLite 迁移 | `sqlite` | 文件工作台读取或写入任务历史时执行 |

新项目如果只需要原有默认模块加设置备份，可以将 `default` 设为 `["single-instance", "window-state", "log-viewer", "settings-transfer"]`。

## 接入服务

在 PowerShell 中用环境变量设置应用自己的 HTTPS 地址。示例域名需要替换为你的服务。地址在编译时写进程序，不要包含令牌或其他私密信息。

```powershell
$env:APP_HEALTH_URL = 'https://api.example.com/status'
npm run dev
```

应用启动不会自动请求服务。点击「测试连接」才会发出 GET 请求。成功条件是 2xx 状态和不超过 1 MiB 的有效 JSON。未配置或地址无效时按钮禁用。地址不能包含登录信息、查询参数或片段。连接超时 5 秒，单次请求超时 15 秒，连接失败、超时或 5xx 最多重试两次，不跟随重定向。发布构建也需要配置同名变量。GitHub Actions 可在构建步骤的 `env` 中引用仓库变量。

[HTTP 命令](../src-tauri/src/commands/http.rs) 复用一个 reqwest 客户端。添加业务接口时，在 Rust 端选定 URL，为响应定义实现 `Deserialize` 的结构体，调用 `get_json::<YourResponse>(url, None).await`，再把页面需要的字段返回前端。避免提供接受任意 URL 或请求头的通用 IPC 命令。该客户端与 R2 更新器各自独立。

## 管理访问令牌

[凭据模块](../src-tauri/src/commands/credentials.rs) 使用 [keyring 的系统原生后端](https://docs.rs/keyring/3.6.3/keyring/)，以应用标识和固定的 `api-token` 名称区分条目。请为不同项目设置独立应用标识。该隔离用于防止项目误用，不防范有权访问同一系统账户的其他进程。

- 只接受 1 到 1024 个可见 ASCII 字符。粘贴令牌本身，省略 `Bearer ` 前缀。
- 提交后清空输入框。历史令牌不会返回页面，页面只能查看是否已保存、替换或确认移除。
- 同时启用 HTTP 时，先核对界面显示的地址。默认测试请求不携带令牌，勾选后再点击测试才会附加 Bearer 令牌。离开设置页或更换令牌后会取消勾选。
- 修改服务地址前请先移除旧令牌。同一应用标识跨版本复用同一凭据条目。重置设置或导入偏好不会删除该条目。Windows 使用凭据管理器，macOS 使用当前用户的钥匙串。系统可能在首次读取或更换签名后提示授权，拒绝访问或钥匙串锁定时不会回退到明文存储。

## 设置文件导入导出

[备份命令](../src-tauri/src/commands/transfer.rs) 使用系统文件对话框。导出到新的 `.json` 文件，不覆盖已有文件。导入限制为 64 KiB，校验应用标识、格式版本和偏好字段。导入后先在页面确认，再走正常的设置保存流程。取消、文件不兼容或解析失败不会写入设置。

备份仅包含主题、语言、侧栏、启动检查、快捷键和任务通知偏好。系统登录启动项、令牌、文件内容、任务记录、日志和签名密钥均不在备份中。此功能只处理模板偏好，业务文件格式需要另行定义。

## 扩展数据库和语言

[数据库模块](../src-tauri/src/platform/database.rs) 以 SQLite `user_version` 记录任务数据库版本。首次打开旧数据库会接管原有 `scans` 表并保留记录。新迁移追加到 `MIGRATIONS` 末尾，避免改动已发布的顺序。多步迁移在同一事务中执行，失败回滚。发现高于当前代码的版本时拒绝写入。

[语言表](../frontend/src/shared/en.json) 使用中文原文作为键，`t('设置')` 随当前语言重新渲染。为新页面的导航项提供 `title` 和可选的 `titleEn`，动态标题或选项放进 Vue 的 `computed` 中。新增 Rust 错误时在 i18n.ts 中补充错误码与英文提示。用户输入、文件名、日志正文和更新说明保留原文。
