# Rust 桌面应用模板 · 架构路线

本文记录已选定的架构及后续路线。已实现 M1 至 M7，创建与运行方式见 [README](README.md)。Windows 安装包已构建，独立环境安装和卸载仍待验证。

## 技术路线

**已确定**　通用桌面应用，Rust 核心 + Web 前端，优先提高界面开发效率。第一版交付 Windows，保留向 macOS 和 Linux 扩展的空间。

**技术栈**　采用 Tauri 2 + Vue 3 + TypeScript + Vite。前端用 Vue 单文件组件组织页面，首版使用原生表单控件和 CSS。先做单窗口，使用系统标题栏。Rust 端用两个 crate 分离桌面集成与业务规则，随同一个应用发布。

选择 [Tauri](https://v2.tauri.app/concept/process-model/) 可以让 Web 界面直接调用本地 Rust 命令，省去单独管理 HTTP 服务、端口和进程生命周期的工作。代价是需要维护前后端的数据契约，并验证各平台的系统 WebView。Vue 是前端建议，团队已有 React 组件资产时可以沿用 React。

## 一次操作如何完成

```mermaid
flowchart LR
    A["Vue 页面"] --> B["功能模块 api.ts"]
    B -->|"invoke"| C["Tauri 命令"]
    C -->|"调用业务规则"| D["app-core"]
    C -->|"读写设置等"| E["platform"]
    E --> F["系统目录和文件"]
```

例如处理本地文件时，命令先检查请求，通过平台层打开文件，再把输入流交给核心库处理，最后将结果摘要返回页面。这样可以用内存数据测试业务规则，也能避免把大文件来回传给 Web 界面。

## 新功能放在哪里

参考 [Tauri 的项目布局](https://v2.tauri.app/start/project-structure/)，根目录用 npm workspace 管理前端和桌面 CLI，用 [Cargo workspace](https://doc.rust-lang.org/cargo/reference/workspaces.html) 管理 Rust 包。页面注册集中在 [pages.ts](frontend/src/app/pages.ts)，设置独立于业务页面。

```text
rust-skeleton/
├─ package.json
├─ frontend/src/                Web 前端
│  ├─ app/                      应用布局、导航、主题和功能注册
│  ├─ shared/                   命令调用封装、错误展示
│  │  └─ ui/                    表格、表单、确认框、菜单与状态反馈
│  └─ features/
│     ├─ settings/              设置页面和调用接口
│     └─ text_stats/            示例页面、api.ts
├─ Cargo.toml                   workspace 成员为 src-tauri 和 crates/app-core
├─ src-tauri/                   桌面应用
│  ├─ tauri.conf.json           应用标识、窗口、打包配置
│  └─ src/
│     ├─ lib.rs                 初始化、依赖组装、命令注册
│     ├─ desktop.rs             系统插件、托盘、快捷键和日志读取
│     ├─ files.rs               文件选择、队列、取消及 SQLite 历史
│     ├─ commands/              settings.rs、text_stats.rs，校验和转换输入输出
│     └─ platform/              路径、配置文件、日志、系统集成
└─ crates/app-core/src/         纯 Rust 业务库
   ├─ lib.rs                    公开业务模块
   ├─ file_scan.rs              按块统计行数，可取消
   └─ text_stats.rs             示例规则和单元测试
```

**依赖方向**　桌面应用依赖 `app-core`。核心库可以用普通 Rust 依赖，不接收窗口对象、Tauri 状态或前端事件。将来需要命令行入口时，可以直接调用核心库。主题、窗口尺寸等纯界面偏好无需经过业务库。

**状态归属**　输入草稿、弹窗和选中项留在页面。已保存的设置由 Rust 管理，前端在保存成功后更新显示。使用 [Tauri 状态管理](https://v2.tauri.app/develop/state-management/) 持有需要共享的服务，按需增加，避免把所有数据放进一把全局锁。

**平台差异**　用 [应用目录 API](https://docs.rs/tauri/latest/tauri/path/struct.PathResolver.html) 定位配置和日志，路径在 Rust 内用 `PathBuf` 传递。Windows 专属调用集中在 `platform/`。引入第二个平台时再补对应实现与打包测试。

## 用一个功能走通架构

示例选择「文本统计」。它无需数据库、网络或额外文件权限，足以验证页面交互、命令调用、业务测试和错误提示。

1. 在 `app-core` 新增 `text_stats` 模块，定义行数和字符数的含义。字符按 Unicode 标量值统计，行数遵循 Rust 的 `str::lines()`。覆盖空串、中文和 Windows 换行。输入 `你好\r\nRust` 应得到 2 行、8 个字符，包含换行符。
2. 在 `commands/text_stats.rs` 添加并注册 `analyze_text`。命令接收 `{ input: { text: string } }`，校验大小后调用核心库，返回 `{ lineCount: number, charCount: number }`。用序列化测试锁定字段名。
3. 在 `features/text_stats/api.ts` 封装 [命令调用](https://v2.tauri.app/develop/calling-rust/)。页面只调用 `analyzeText(text)`，开发时可替换为模拟实现，在浏览器里独立调试加载、成功和失败状态。
4. 把页面加入导航。删除该功能时，移除前后端对应模块及注册项，检查设置页和打包流程仍能独立工作。

## 哪些约定值得提前固定

| 主题 | 第一版约定 | 何时扩展 |
| --- | --- | --- |
| 接口 | 返回业务结果或可序列化的错误 `{ code, message }`。前端根据稳定的错误码处理，详细原因写入日志 | 命令增多、字段频繁变化时，从 Rust 类型生成 TypeScript 定义 |
| 配置 | 用带版本号的 JSON 保存少量偏好。写入时先写临时文件，再安全替换。读取失败保留原件并提示用户 | 出现大量记录、索引查询或事务需求时引入 SQLite 和迁移 |
| 任务 | 文件任务在工作线程执行。工作台仅在有活动任务时每 200 毫秒读取进度，按 ID 取消 | 更新下载用 [Channel](https://v2.tauri.app/develop/calling-frontend/#channels) 传进度。更多业务复用同一队列时再抽取通用调度接口 |
| 权限 | 默认只加载本地界面。逐项开放插件权限，命令入口校验路径、参数与操作范围。日志避免记录输入正文和凭据 | 增加窗口时，按 [Tauri 权限说明](https://v2.tauri.app/security/capabilities/) 显式限制自定义命令的调用范围，默认注册的命令可被所有应用窗口调用 |

## 模板怎么复用

通过 `npm run create` 复制源码并生成独立项目。新项目的 README 记录来源模板版本，每个应用独立维护依赖和发布节奏。等多个项目确实需要同步修复同一段代码，再把那部分提取为共享库。

| 变动频率 | 内容 | 新项目如何处理 |
| --- | --- | --- |
| 每次都改 | 应用名、包名、应用标识、图标、版本、发布信息 | 通过同一份初始化清单替换，校验旧标识是否残留 |
| 通常保留 | 启动流程、窗口、设置、日志、错误展示、构建检查 | 验证能直接运行，按项目调整默认值 |
| 每次替换 | 示例页面、示例业务、示例测试 | 删除示例模块和注册项，仍能启动并打开设置 |
| 按发布方式启用 | [Cloudflare R2 更新](docs/R2-UPDATES.md) | 每个应用使用独立的更新路径和密钥对。签名发布时嵌入 HTTPS 地址与验证公钥 |
| 按项目选择 | [桌面模块](docs/DESKTOP.md) | Cargo features 决定 Rust 编译和命令注册，前端按运行时返回的能力显示入口 |

验收时把两个从模板创建的应用安装在同一台机器上。分别修改设置、重启并卸载其中一个，检查另一个的配置、日志和启动入口是否保持独立。

## 构建与发布

[发布脚本](docs/RELEASE.md) 在桌面客户端之外运行。`scripts/version.mjs` 管理工作区版本与更新日志，`scripts/release.mjs` 协调检查、NSIS 构建、签名和本机验签，`scripts/r2.mjs` 负责上传与公网核对。通过验签的目录可独立归档并在另一个环境复验，上传任务无需私钥。客户端仅持有公开更新地址和公钥。

版本切换以 R2 中的 `latest.json` 为准。先写入版本化安装包并从公网核对内容，再用条件写入更新清单。构建出错时回退本次版本改动。上传中断时保留已签名的产物，允许按原字节重试。

## 实施顺序

| 里程碑 | 交付内容 | 通过条件 |
| --- | --- | --- |
| M1 · 验证选型 | 单窗口、两个 Rust crate、文本统计页面、首个 [Windows NSIS 安装包](https://v2.tauri.app/distribute/windows-installer/) | 核心库可单独测试。Windows 测试机无需安装开发工具即可启动，能正确处理中文和换行，并能卸载 |
| M2 · 补齐通用能力 | 设置页、主题切换、配置持久化、日志和错误反馈 | 重启后设置保留。配置损坏时能启动并保留原文件。命令失败时界面可恢复 |
| M3 · 验证模板复用 | 初始化脚本、移除示例开关、开发说明、Windows 持续集成 | 从同一版本生成两个独立应用。删除示例后通过 Rust 格式检查、Clippy、测试、前端类型检查、页面测试和安装包构建 |
| M4 · 可选桌面能力 | 系统集成、文件工作台、后台任务、SQLite、日志查看器 | 完整、默认和无模块配置可以编译，文件任务可取消，关闭模块后不提供对应系统命令 |
| M5 · 自动构建与发布 | 版本管理、更新日志、签名打包、R2 上传和标签工作流 | 生成项目能独立升版和打包。无需私钥即可复验，篡改包与错误版本被拒绝，模拟上传失败时可安全重试 |
| M6 · 桌面布局与界面组件 | 自适应侧栏、统一页头、[通用组件](docs/UI.md)与交互测试 | 深浅主题在最小、默认和宽窗口下可用。无示例项目可以直接使用组件并通过构建 |
| M7 · [业务基础设施](docs/SERVICES.md) | HTTP 客户端、Windows 凭据、JSON 偏好备份、数据库迁移、中英文切换 | 旧记录可迁移，失败回滚。备份不含凭据，跨应用导入被拒绝。三个新模块可独立编译 |

后续发布验收应覆盖不同应用的独立安装卸载、实际 R2 地址、签名安装包的跨版本升级及配置保留。
