mod commands;
// creator:start
#[cfg(debug_assertions)]
mod creator;
// creator:end
mod desktop;
#[cfg(feature = "drop-files")]
mod files;
mod health;
mod platform;

use tauri::Manager;

pub fn run() {
    let context = tauri::generate_context!();
    let health = health::Health::begin(&context.config().identifier);
    let safe = health.safe_mode();
    let builder = desktop::plugins(tauri::Builder::default(), safe).manage(health);
    let builder = if safe {
        builder.invoke_handler(tauri::generate_handler![
            health::startup_info,
            health::ui_ready,
            health::report_fault,
            health::export_diagnostics,
            health::close_recovery,
        ])
    } else {
        // creator:start
        #[cfg(debug_assertions)]
        let builder = builder.manage(creator::Creator::default());
        // creator:end
        builder
            .setup(|app| {
                app.manage(platform::LocalData::init(app.handle()));
                app.manage(commands::updates::UpdateService::init(app.handle())?);
                desktop::setup(app.handle());
                #[cfg(feature = "multi-window")]
                if let Some(main) = app.get_webview_window("main") {
                    let handle = app.handle().clone();
                    main.on_window_event(move |event| {
                        if matches!(event, tauri::WindowEvent::Destroyed)
                            && let Some(child) = handle.get_webview_window("companion")
                        {
                            let _ = child.close();
                        }
                    });
                }
                #[cfg(feature = "drop-files")]
                files::setup(app.handle());
                Ok(())
            })
            .invoke_handler(tauri::generate_handler![
                health::startup_info,
                health::ui_ready,
                health::report_fault,
                health::export_diagnostics,
                // creator:start
                #[cfg(debug_assertions)]
                creator::creator_pick,
                #[cfg(debug_assertions)]
                creator::creator_environment,
                #[cfg(debug_assertions)]
                creator::creator_generate,
                // creator:end
                commands::settings::load_settings,
                commands::settings::save_settings,
                desktop::desktop_info,
                desktop::window_control,
                #[cfg(feature = "http-client")]
                commands::http::check_service,
                #[cfg(all(any(windows, target_os = "macos"), feature = "credentials"))]
                commands::credentials::credential_status,
                #[cfg(all(any(windows, target_os = "macos"), feature = "credentials"))]
                commands::credentials::store_credential,
                #[cfg(all(any(windows, target_os = "macos"), feature = "credentials"))]
                commands::credentials::delete_credential,
                #[cfg(feature = "settings-transfer")]
                commands::transfer::import_settings,
                #[cfg(feature = "settings-transfer")]
                commands::transfer::export_settings,
                #[cfg(feature = "tray")]
                desktop::hide_to_tray,
                #[cfg(feature = "autostart")]
                desktop::set_autostart,
                #[cfg(feature = "notifications")]
                desktop::test_notification,
                #[cfg(feature = "log-viewer")]
                desktop::recent_logs,
                #[cfg(feature = "drop-files")]
                files::list_files,
                #[cfg(feature = "drop-files")]
                files::pick_files,
                #[cfg(feature = "drop-files")]
                files::clear_files,
                #[cfg(feature = "tasks")]
                files::start_tasks,
                #[cfg(feature = "tasks")]
                files::cancel_task,
                #[cfg(feature = "tasks")]
                files::pause_task,
                #[cfg(feature = "file-tools")]
                files::pick_folder,
                #[cfg(feature = "file-tools")]
                files::copy_files,
                #[cfg(feature = "sqlite")]
                files::recent_results,
                #[cfg(feature = "sqlite")]
                files::records,
                commands::updates::check_update,
                commands::updates::download_update,
                commands::updates::cancel_update,
                commands::updates::install_update,
                #[cfg(feature = "downloads")]
                commands::downloads::download_sources,
                #[cfg(feature = "downloads")]
                commands::downloads::run_download,
                #[cfg(feature = "downloads")]
                commands::downloads::stop_download,
                #[cfg(feature = "serial")]
                commands::serial::ports,
                #[cfg(feature = "serial")]
                commands::serial::serial_send,
                #[cfg(feature = "serial")]
                commands::serial::serial_connect,
                #[cfg(feature = "websocket")]
                commands::socket::socket_send,
                #[cfg(feature = "websocket")]
                commands::socket::socket_connect,
                #[cfg(feature = "multi-window")]
                commands::windows::focus_window,
                // pages:commands
                // example:start
                commands::text_stats::analyze_text,
                // example:end
            ])
    };
    builder
        .build(context)
        .expect("failed to build the desktop application")
        .run(|handle, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows,
                ..
            } = event
            {
                desktop::reopen(handle, has_visible_windows);
            }
            if let tauri::RunEvent::Exit = event {
                handle.state::<health::Health>().finish();
            }
        });
}
