#[cfg(any(
    feature = "tray",
    feature = "shortcut",
    feature = "autostart",
    feature = "notifications",
    feature = "log-viewer"
))]
use crate::commands::CommandError;
#[cfg(any(
    target_os = "macos",
    feature = "single-instance",
    feature = "tray",
    feature = "shortcut",
    feature = "notifications"
))]
use tauri::Manager;
use tauri::{AppHandle, Builder, Wry};
#[cfg(feature = "autostart")]
use tauri_plugin_autostart::ManagerExt;

pub fn plugins(builder: Builder<Wry>, safe: bool) -> Builder<Wry> {
    // The single-instance plugin must run before other plugins.
    #[cfg(feature = "single-instance")]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)));
    if safe {
        return builder;
    }
    #[cfg(feature = "window-state")]
    let builder = {
        use tauri_plugin_window_state::{Builder, StateFlags};
        builder.plugin(
            Builder::new()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
    };
    #[cfg(feature = "autostart")]
    let builder = builder.plugin(tauri_plugin_autostart::Builder::new().build());
    #[cfg(feature = "shortcut")]
    let builder = builder.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, _, event| {
                if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                    show(app);
                }
            })
            .build(),
    );
    #[cfg(feature = "notifications")]
    let builder = builder.plugin(tauri_plugin_notification::init());
    builder
}

#[cfg(any(
    target_os = "macos",
    feature = "single-instance",
    feature = "tray",
    feature = "shortcut"
))]
fn show(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    let _ = app.show();
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn reopen(app: &AppHandle, has_visible_windows: bool) {
    // A visible companion window can mask a hidden or minimized main window.
    if !has_visible_windows
        || app.get_webview_window("main").is_some_and(|window| {
            matches!(window.is_visible(), Ok(false)) || matches!(window.is_minimized(), Ok(true))
        })
    {
        show(app);
    }
}

pub fn setup(_app: &AppHandle) {
    #[cfg(feature = "tray")]
    if build_tray(_app).is_err() {
        tracing::warn!("tray unavailable");
    }
    #[cfg(feature = "shortcut")]
    if preferences(_app).shortcut && shortcut(_app, true).is_err() {
        tracing::warn!("global shortcut unavailable");
    }
}

#[cfg(any(feature = "shortcut", feature = "tray", feature = "notifications"))]
pub fn preferences(app: &AppHandle) -> crate::platform::settings::Preferences {
    use crate::platform::LocalData;
    #[cfg(feature = "settings")]
    use crate::platform::settings;
    #[cfg(not(feature = "settings"))]
    {
        *app.state::<LocalData>()
            .session
            .lock()
            .unwrap_or_else(|e| e.into_inner())
    }
    #[cfg(feature = "settings")]
    {
        if let Some(path) = app.state::<LocalData>().settings_file.as_ref()
            && let Ok(settings::ReadResult::Ready(p)) = settings::read(path)
        {
            return p;
        }
        settings::Preferences::default()
    }
}

#[cfg(feature = "tray")]
struct TrayLabels(tauri::menu::MenuItem<Wry>, tauri::menu::MenuItem<Wry>);

#[cfg(feature = "tray")]
pub fn translate_tray(app: &AppHandle, locale: crate::platform::settings::Locale) {
    if let Some(items) = app.try_state::<TrayLabels>() {
        let english = locale == crate::platform::settings::Locale::English;
        let _ = items.0.set_text(if english {
            "Show window"
        } else {
            "显示主窗口"
        });
        let _ = items.1.set_text(if english { "Quit" } else { "退出" });
    }
}

#[cfg(feature = "tray")]
fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    use tauri::{
        menu::{Menu, MenuItem},
        tray::TrayIconBuilder,
    };
    let open = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "exit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let icon = TrayIconBuilder::with_id("main")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .tooltip(&app.package_info().name)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show(app),
            "exit" => app.exit(0),
            _ => {}
        });
    // On macOS a click opens the menu and only an explicit menu action shows the window.
    #[cfg(not(target_os = "macos"))]
    let icon = icon.on_tray_icon_event(|tray, event| {
        use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
        if matches!(
            event,
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
        ) {
            show(tray.app_handle());
        }
    });
    let icon = match app.default_window_icon() {
        Some(image) => icon.icon(image.clone()),
        None => icon,
    };
    icon.build(app)?;
    app.manage(TrayLabels(open, quit));
    translate_tray(app, preferences(app).locale);
    Ok(())
}

#[cfg(feature = "tray")]
#[tauri::command]
pub fn hide_to_tray(app: AppHandle, window: tauri::WebviewWindow) -> Result<(), CommandError> {
    if app.tray_by_id("main").is_some() && window.hide().is_ok() {
        return Ok(());
    }
    Err(CommandError {
        code: "TRAY_UNAVAILABLE",
        message: "托盘不可用，窗口保持打开。",
    })
}

#[cfg(feature = "shortcut")]
const SHORTCUT: &str = "Ctrl+Shift+Space";

#[cfg(feature = "shortcut")]
pub fn shortcut_active(app: &AppHandle) -> bool {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    app.global_shortcut().is_registered(SHORTCUT)
}

#[cfg(feature = "shortcut")]
pub fn shortcut(app: &AppHandle, enabled: bool) -> Result<bool, CommandError> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let keys = app.global_shortcut();
    let previous = keys.is_registered(SHORTCUT);
    if enabled != previous {
        let result = if enabled {
            keys.register(SHORTCUT)
        } else {
            keys.unregister(SHORTCUT)
        };
        result.map_err(|_| CommandError {
            code: "SHORTCUT_FAILED",
            message: "快捷键切换失败，请检查 Ctrl+Shift+Space 是否已被占用。",
        })?;
    }
    Ok(previous)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopInfo {
    tray: bool,
    single_instance: bool,
    window_state: bool,
    autostart: Option<bool>,
    shortcut: bool,
    drop_files: bool,
    tasks: bool,
    sqlite: bool,
    notifications: bool,
    log_viewer: bool,
    credentials: bool,
    settings_transfer: bool,
    http_client: bool,
    service_url: Option<String>,
}

#[tauri::command]
pub fn desktop_info(_app: AppHandle) -> DesktopInfo {
    #[cfg(feature = "autostart")]
    let autostart = _app.autolaunch().is_enabled().ok();
    #[cfg(not(feature = "autostart"))]
    let autostart = None;
    #[cfg(feature = "tray")]
    let tray = _app.tray_by_id("main").is_some();
    #[cfg(not(feature = "tray"))]
    let tray = false;
    DesktopInfo {
        tray,
        single_instance: cfg!(feature = "single-instance"),
        window_state: cfg!(feature = "window-state"),
        autostart,
        shortcut: cfg!(feature = "shortcut"),
        drop_files: cfg!(feature = "drop-files"),
        tasks: cfg!(feature = "tasks"),
        sqlite: cfg!(feature = "sqlite"),
        notifications: cfg!(feature = "notifications"),
        log_viewer: cfg!(feature = "log-viewer"),
        credentials: cfg!(all(
            any(windows, target_os = "macos"),
            feature = "credentials"
        )),
        settings_transfer: cfg!(feature = "settings-transfer"),
        http_client: cfg!(feature = "http-client"),
        #[cfg(feature = "http-client")]
        service_url: crate::commands::http::configured_url().map(|url| url.to_string()),
        #[cfg(not(feature = "http-client"))]
        service_url: None,
    }
}

#[cfg(feature = "autostart")]
#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, CommandError> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result
        .and_then(|_| manager.is_enabled())
        .map_err(|_| CommandError {
            code: "AUTOSTART_FAILED",
            message: "修改开机自启动失败，请检查系统权限。",
        })
}

#[cfg(feature = "notifications")]
pub fn notify(app: &AppHandle, body: &str, english: &str) -> Result<(), CommandError> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(&app.package_info().name)
        .body(
            if preferences(app).locale == crate::platform::settings::Locale::English {
                english
            } else {
                body
            },
        )
        .show()
        .map_err(|_| CommandError {
            code: "NOTIFY_FAILED",
            message: "通知发送失败，请检查系统通知权限。",
        })
}

#[cfg(feature = "notifications")]
#[tauri::command]
pub fn test_notification(app: AppHandle) -> Result<(), CommandError> {
    notify(
        &app,
        "桌面通知测试成功",
        "Desktop notifications are working.",
    )
}

#[cfg(feature = "log-viewer")]
#[tauri::command]
pub async fn recent_logs(
    data: tauri::State<'_, crate::platform::LocalData>,
) -> Result<Vec<String>, CommandError> {
    let failure = || CommandError {
        code: "LOG_READ",
        message: "暂时无法读取日志，请稍后重试。",
    };
    let dir = data.log_dir.as_ref().ok_or_else(failure)?;
    let latest = std::fs::read_dir(dir)
        .map_err(|_| failure())?
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|ty| ty.is_file()))
        .filter(|entry| {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            name.starts_with("desktop.") && name.ends_with(".log")
        })
        .map(|e| e.path())
        .max();
    let Some(path) = latest else {
        return Ok(Vec::new());
    };
    std::fs::File::open(path)
        .and_then(|file| tail(file, 65536))
        .map_err(|_| failure())
}

// Newest first. Reading from the middle of a file usually starts inside a line, which
// would otherwise appear as an entry without a time or level.
#[cfg(feature = "log-viewer")]
fn tail(mut file: impl std::io::Read + std::io::Seek, limit: u64) -> std::io::Result<Vec<String>> {
    use std::io::{Read, SeekFrom};
    let offset = file.seek(SeekFrom::End(0))?.saturating_sub(limit);
    // Include the previous byte to tell a whole first line from a partial one.
    let start = offset.saturating_sub(1);
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::new();
    file.take(limit + 1).read_to_end(&mut bytes)?;
    let mut text = &bytes[..];
    if offset > 0 {
        let end = text
            .iter()
            .position(|&b| b == b'\n')
            .map_or(text.len(), |i| i + 1);
        text = &text[end..];
    }
    Ok(String::from_utf8_lossy(text)
        .lines()
        .rev()
        .take(200)
        .map(str::to_owned)
        .collect())
}

#[tauri::command]
pub fn window_control(window: tauri::WebviewWindow, action: &str) -> Result<(), &'static str> {
    if window.label() != "main" {
        return Err("WINDOW");
    }
    match action {
        "custom" => window.set_decorations(false),
        "drag" => window.start_dragging(),
        "minimize" => window.minimize(),
        "maximize" => match window.is_maximized() {
            Ok(true) => window.unmaximize(),
            Ok(false) => window.maximize(),
            Err(err) => Err(err),
        },
        "close" => window.close(),
        _ => return Err("WINDOW"),
    }
    .map_err(|_| "WINDOW")
}

#[cfg(all(test, feature = "log-viewer"))]
mod tests {
    use super::tail;
    use std::io::Cursor;

    #[test]
    fn log_tail_is_newest_first_and_drops_a_partial_first_line() {
        let read = |text: &str, limit| tail(Cursor::new(text.as_bytes()), limit).unwrap();
        assert_eq!(read("one\ntwo\n", 100), ["two", "one"]);
        assert_eq!(read("first\nsecond\nthird\n", 10), ["third"]);
        // A limit on a line boundary keeps the complete line.
        assert_eq!(read("first\nsecond\nthird\n", 13), ["third", "second"]);
        assert_eq!(read("没有换行的长日志", 4), [""; 0]);
        assert!(read("", 100).is_empty());
        assert_eq!(read(&"x\n".repeat(300), 65536).len(), 200);
    }
}
