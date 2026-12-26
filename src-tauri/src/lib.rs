mod commands;
mod desktop;
#[cfg(feature = "drop-files")]
mod files;
mod platform;

use tauri::Manager;

pub fn run() {
    desktop::plugins(tauri::Builder::default())
        .setup(|app| {
            app.manage(platform::LocalData::init(app.handle()));
            app.manage(commands::updates::UpdateService::init(app.handle())?);
            desktop::setup(app.handle());
            #[cfg(feature = "drop-files")]
            files::setup(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::settings::load_settings,
            commands::settings::save_settings,
            desktop::desktop_info,
            #[cfg(feature = "http-client")]
            commands::http::check_service,
            #[cfg(all(windows, feature = "credentials"))]
            commands::credentials::credential_status,
            #[cfg(all(windows, feature = "credentials"))]
            commands::credentials::store_credential,
            #[cfg(all(windows, feature = "credentials"))]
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
            #[cfg(feature = "sqlite")]
            files::recent_results,
            commands::updates::check_update,
            commands::updates::download_update,
            commands::updates::install_update,
            commands::text_stats::analyze_text,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run the desktop application");
}
