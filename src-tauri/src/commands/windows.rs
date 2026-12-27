use super::CommandError;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[tauri::command]
pub async fn focus_window(app: AppHandle, main: bool) -> Result<(), CommandError> {
    let error = CommandError {
        code: "WINDOW",
        message: "无法打开窗口。",
    };
    let name = if main { "main" } else { "companion" };
    let window = match app.get_webview_window(name) {
        Some(window) => window,
        None if !main => {
            WebviewWindowBuilder::new(&app, name, WebviewUrl::App("index.html".into()))
                .title(&app.package_info().name)
                .inner_size(460., 320.)
                .min_inner_size(320., 220.)
                .build()
                .map_err(|_| error)?
        }
        None => return Err(error),
    };
    window
        .show()
        .and_then(|_| window.unminimize())
        .and_then(|_| window.set_focus())
        .map_err(|_| error)
}
