# 可选桌面模块

在 src-tauri/Cargo.toml 的 [features] 区域修改 default 列表，重新构建即可生效。空列表保留设置、日志写入和更新机制，关闭全部可选模块。Web 预览只运行前端功能，桌面模块需要运行 npm run dev。

| Cargo feature | 作用 |
| --- | --- |
| tray | 标题栏按钮隐藏主窗口。Windows 左键点击托盘图标恢复，右键打开菜单。macOS 点击菜单栏图标可选择显示主窗口或退出 |
| single-instance | 后续实例唤起首个窗口。不同应用须使用独立应用标识 |
| autostart | 在设置页手动切换当前系统用户的登录启动项。建议在安装后的正式版启用，移除模块前先关闭启动项 |
| shortcut | 在设置中启用 Ctrl + Shift + Space 唤起主窗口。不同应用同时使用该快捷键时可能冲突 |
| window-state | 恢复窗口位置、大小和最大化状态，不持久化隐藏状态 |
| drop-files | 由系统文件选择器或窗口拖放事件提供路径。界面只取得编号、名称和元数据，最多 64 个普通文件 |
| tasks | 自动启用 drop-files。选择文件后手动启动行数统计，同时处理两个文件。按 LF 计算，末尾无 LF 的非空行也计入。支持暂停、继续、取消和重试 |
| notifications | 在设置中发送测试通知，配合 tasks 可启用任务结束通知。能否显示取决于安装状态和系统通知设置 |
| sqlite | 自动启用 tasks。应用本地数据目录的 tasks.sqlite3 只保留最近 50 次成功统计的时间、字节数和行数 |
| log-viewer | 查看最近日志文件末尾最多 64 KiB 和 200 行，可筛选与刷新 |
| settings-transfer | 通过系统文件对话框导入、导出当前应用的 JSON 偏好 |
| credentials | 保存、替换或移除 Windows 凭据管理器或 macOS 钥匙串中的 API 令牌 |
| http-client | 使用构建时指定的 HTTPS 地址测试 JSON 服务连接 |

语言切换、凭据、HTTP、偏好备份和 SQLite 升级详见[业务基础设施](SERVICES.md)。

在 macOS 上，点击 Dock 中的应用图标可恢复已隐藏或最小化的主窗口。即使辅助窗口仍然可见，也能找回主窗口。主窗口已经可见时，应用会保留当前窗口焦点。这个行为不依赖 `tray` 模块。启用 `tray` 后，点菜单栏图标只展开菜单，选择「显示主窗口」才会恢复窗口。窗口关闭按钮仍按原有规则关闭窗口。

关闭应用会终止未完成的任务，任务队列不跨进程恢复。设置页的恢复默认值会重置快捷键和任务通知偏好，系统登录启动项单独管理。

## 维护位置

- src-tauri/src/desktop.rs 负责系统插件和窗口行为，src-tauri/src/files.rs 负责文件队列、后台工作线程和 SQLite 摘要。纯 Rust 处理逻辑位于 crates/app-core/src/file_scan.rs。
- frontend/src/features/desktop 按 Rust 报告的模块状态显示控制项。文件事件只给主窗口开放监听与取消监听权限。
- 新增业务处理时可替换 scan 函数，按块报告进度并在收到取消信号时及时返回。耗时计算放到工作线程，避免占用界面线程。

相关文档包括 [Tauri 系统托盘](https://v2.tauri.app/learn/system-tray/)、[单实例](https://v2.tauri.app/plugin/single-instance/)、[窗口状态](https://v2.tauri.app/plugin/window-state/)、[登录启动](https://v2.tauri.app/plugin/autostart/)、[全局快捷键](https://v2.tauri.app/plugin/global-shortcut/)和[通知](https://v2.tauri.app/plugin/notification/)。

新增下载、串口、WebSocket、文件工具、缓存、辅助窗口和引导的使用方法详见[模块指南](MODULES.md)。
