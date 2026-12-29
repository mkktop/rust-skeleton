# 桌面模块与开发工具

## 从零创建一个带任务中心的应用

在已安装依赖的模板目录中执行。先确认自己有权使用本模板，详见 [LICENSE](../LICENSE)。

```powershell
npm run create -- --name batch-tools --modules single-instance,window-state,sqlite,file-tools,downloads,cache,multi-window,onboarding
cd ../batch-tools
npm run add -- page reports 报表 Reports
npm run check
npm run dev
```

## 生成范围

- `--mode minimal` 或单独的 `--modules none` 只生成 Vue 页面和 Tauri 窗口。在 `frontend/src/App.vue` 编写界面。此模式不含页面脚手架、设置、日志、诊断、发布和业务示例。
- `--mode selected` 默认保留应用框架。`--modules none` 配合这个显式模式可生成空框架。需要示例时追加 `--example`。只选 `sqlite` 会随之保留 `tasks` 和 `drop-files`。`downloads` 依赖 `http-client`，与 `updater` 可各自使用。
- `--mode full` 保留所有模块源码，默认启用全部，也可用 `--modules` 指定启用的子集。之后可在 Cargo 清单中调整 `default` 并重启 Vite。

向导和 CLI 共用 [模块目录](../frontend/modules.json)，依赖关系由 [Cargo features](../src-tauri/Cargo.toml) 定义。默认推荐单实例、窗口记忆、日志查看和设置持久化。`log-viewer` 自动带上 `logging`，`settings-transfer` 需要 `settings`。未选 `settings` 时主题和语言只在当前会话生效。`diagnostics` 控制启动检测、恢复入口和诊断导出。

按需模式配置 GitHub、R2 或自定义 HTTPS 地址后会自动加上 `updater`，仅保留配置过的渠道发布工具。只选 `updater` 且未填写地址会保留全部渠道以便稍后配置。使用 `npm run build` 构建普通安装包无需更新服务。

## 增减模块

在原模板仓库运行下面的命令。目标项目无需保留模板生成器。

```powershell
npm run modules -- ../batch-tools add diagnostics
npm run modules -- ../batch-tools add diagnostics --apply
npm run modules -- ../batch-tools remove diagnostics --apply
```

默认只预览。命令会比较相同模板生成的两份参考项目，只处理模块变化涉及的文件。通过 `npm run add` 增加的页面、版本号变化和 release.json 会保留，编辑过的 README、AGENTS 与 CHANGELOG 不会改写，只给出提示。其他待改文件已被编辑、同名文件已存在或路径包含符号链接时，命令停止并列出冲突。请先提交自己的修改并检查预览。若其他模块仍依赖待移除的模块，请同时列出这些模块。更新源和公钥需要先自行备份并清空。旧项目没有生成基线时不会被自动修改。极简项目添加模块后切换到按需框架，移除最后一个模块时恢复极简入口。执行后在目标项目运行 `npm ci` 和 `npm run check`。

生成时先在目标旁边创建临时目录。常规失败会清理临时目录，已有项目不覆盖。CLI 默认安装依赖、构建前端并检查 Rust。向导以及 `--skip-check` 跳过安装和构建。生成锁文件和格式化仍需要 npm、Cargo 和 rustfmt。首次运行可能需要下载 Cargo 索引。签名密钥单独存放在用户目录，生成失败后仍请保管好已经写入的密钥。

## 业务页面和类型

`npm run add -- page device-list 设备列表 "Device list"` 会创建 Vue 页面、组合式函数、类型、调用封装、Rust 命令、业务函数和测试。导航标题可省略。生成的页面演示 Unicode 字符计数，在浏览器中使用本地实现，在桌面中调用 Rust。已有同名页面会阻止写入。保留 pages.ts 和 lib.rs 中标有 pages 的注释，后续注册使用这些位置。

修改 Rust 数据类型后运行 `npm run contracts`。生成器读取 [contracts.mjs](../scripts/contracts.mjs) 中列出的结构体和枚举，支持本项目使用的基本类型、Option、camelCase、枚举重命名和跳过字段。新类型需登记，不支持的字段会中止生成。运行 `npm run check` 检查模块名、[英文词条](../frontend/src/shared/en.json)、占位符和类型是否一致。页面内中文词条使用 `t('设置')`，导航标题由中英文参数提供。

## 文件与任务

- `tasks` 开启文件工作台，最多入队 64 个文件，同时扫描两个。进度事件约每 150 毫秒发送一次，每次只带一条记录。暂停保留工作线程和当前位置，继续、取消在下一个读取边界生效。重新开始会重试失败和已取消项。任务中心汇总文件和下载进度，操作入口在各自的面板里。
- `file-tools` 启用文件夹递归选择和批量复制。遍历达到 10,000 个目录项会中止，无法读取的子目录会跳过并计入提示。复制把列表中的文件放进用户选择的同一目录，跳过重名文件，不删除源文件。出错前已完成的副本会保留。
- `sqlite` 复用数据库连接，在后台线程执行查询。迁移版本 2 为应用增加 records 表，独立的 SQLite 页面支持按键写入、修改、搜索和确认删除。列表按键排序，最多显示 100 项。键和值上限分别为 128 和 4096 个 UTF-8 字节。扫描历史仍只保留最近 50 条。
- `cache` 使用本地 Web 存储按应用标识隔离缓存。默认有效期 3600 秒，访问时清理过期项，按写入时间淘汰旧项。上限为 100 条和 1 MiB。缓存和 SQLite 都只适合非敏感数据，令牌使用 Windows 凭据管理器或 macOS 钥匙串。
- `multi-window` 在任务中心打开辅助窗口，主窗口通过 BroadcastChannel 发送任务摘要。重复打开会聚焦已有窗口。配合 `window-state` 可记住窗口位置和大小。主窗口关闭时辅助窗口一起关闭。
- `onboarding` 在生成项目首次启动时显示引导，点击「开始使用」后记住选择。

## 网络和设备

下面的地址是占位示例。把要使用的地址换成实际服务，并在构建前设置。WebView 不接受自由输入的网络目标，地址里不能含凭据、查询参数或片段。

```powershell
$env:APP_HEALTH_URL = "https://api.example.org/status"
$env:APP_DOWNLOAD_URLS = "https://files.example.org/a.zip,https://files.example.org/b.zip"
$env:APP_WS_URL = "wss://api.example.org/events"
npm run dev
```

| 选项 | 行为 |
| --- | --- |
| http-client | 连接超时 5 秒，健康检查每次最多 15 秒。GET 遇到连接错误、超时、5xx 时最多重试两次。可选运行时变量 APP_HTTPS_PROXY 为健康检查、下载及更新安装包设置代理 |
| downloads | 最多配置 32 个 HTTPS 资源，同时下载 3 个，单个上限 8 GiB。默认文件名取自下载地址，保存时选择未占用的文件名。限速单位为 KiB/s，0 表示不限速，开始或继续时生效 |
| serial | 先刷新设备，再选择串口与波特率。可按 UTF-8 文本或十六进制收发，发送文本时可附加 LF、CR 或 CRLF，单次最多 4096 字节。连接中断后每两秒重试，断开按钮结束重试。设备重新枚举成不同端口时需重新选择 |
| websocket | 只连接配置的 WSS 服务。每 20 秒心跳，重连间隔逐步增加到 30 秒，单条消息不超过 64 KiB。示例展示文本消息 |

下载暂停或网络中断时，保留本次进程中的临时文件。服务提供强 ETag 并正确响应 Range 和 If-Range 时从断点继续，返回完整响应时从头开始。不匹配的分段响应会被拒绝。取消会丢弃本次进度。进程重启后需重新下载。

更新安装包独立使用 256 MiB 上限。下载过程写入临时文件，可取消。官方更新器验签和安装时会短暂读取完整内容，签名或版本不匹配时拒绝安装。正式发布前在所选平台和架构上验证安装与升级。

## 同步模板变更

用新版模板在另一个目录生成模块、示例选项相同的干净项目。在现有项目提交或备份本地工作，再执行以下命令。

```powershell
npm run upgrade:template -- ../reference-app
npm run upgrade:template -- ../reference-app --apply
npm run check
npm run build:web
cargo test --workspace --locked
```

第一条只预览。第二条根据 template.json 的生成时摘要更新未修改的源码、脚本和文档。发现冲突、新增文件或删除文件时整次停止，需手动合并。依赖、锁文件、版本、品牌、签名和工作流配置需要单独审查。只使用可信的参考项目。旧项目如果没有生成时的 template.json，需手动对比源码。

## 验证

模板根目录的 `npm run test:matrix` 会在独立目录分别创建极简窗口、空框架、推荐配置、下载工具和完整项目，校验格式、类型、前端产物和 Rust 编译。带应用框架的项目还会生成业务页面并测试核心库。在 Windows 上还会逐个执行 Tauri 正式构建并跳过安装包封装。单独测试 Web 界面前运行 `npm run build:web` 和 `npm ci --prefix tests/ui`，再运行 `npm test --prefix tests/ui`。默认使用 Edge，也可设置 CHROMIUM_PATH 指向本机 Chromium。
