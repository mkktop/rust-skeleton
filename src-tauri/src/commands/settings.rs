use super::CommandError;
#[cfg(feature = "settings")]
use crate::platform::settings::{self, ReadResult};
use crate::platform::{LocalData, settings::Preferences};
use serde::Serialize;
use std::path::PathBuf;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsInfo {
    preferences: Preferences,
    damaged: bool,
    config_path: PathBuf,
    log_dir: Option<PathBuf>,
    version: &'static str,
    updates_enabled: bool,
}

#[cfg(feature = "settings")]
const UNAVAILABLE: CommandError = CommandError {
    code: "SETTINGS_UNAVAILABLE",
    message: "无法读取设置，请检查配置目录权限后重试。",
};

#[tauri::command]
pub async fn load_settings(
    _app: tauri::AppHandle,
    data: tauri::State<'_, LocalData>,
) -> Result<SettingsInfo, CommandError> {
    #[cfg(not(feature = "settings"))]
    let (preferences, damaged, path) = (
        *data.session.lock().unwrap_or_else(|e| e.into_inner()),
        false,
        PathBuf::new(),
    );
    #[cfg(feature = "settings")]
    let (preferences, damaged, path) = {
        let path = data.settings_file.as_ref().ok_or(UNAVAILABLE)?;
        let loaded = {
            let path = path.clone();
            tauri::async_runtime::spawn_blocking(move || settings::read(&path))
                .await
                .map_err(|_| UNAVAILABLE)?
        };
        let (preferences, damaged) = match loaded {
            Ok(ReadResult::Ready(prefs)) => (prefs, false),
            Ok(ReadResult::Damaged(_)) => {
                tracing::warn!("invalid settings, using defaults");
                (Preferences::default(), true)
            }
            Ok(ReadResult::Unsupported) => {
                tracing::warn!("unsupported settings version");
                return Err(CommandError {
                    code: "UNSUPPORTED_VERSION",
                    message: "配置版本不兼容，已停用设置写入。请使用对应版本的应用。",
                });
            }
            Err(err) => {
                tracing::error!(kind = ?err.kind(), "failed to load settings");
                return Err(UNAVAILABLE);
            }
        };
        (preferences, damaged, path.clone())
    };
    #[cfg(feature = "shortcut")]
    let preferences = Preferences {
        shortcut: crate::desktop::shortcut_active(&_app),
        ..preferences
    };
    Ok(SettingsInfo {
        preferences,
        damaged,
        config_path: path,
        log_dir: data.log_dir.clone(),
        version: env!("CARGO_PKG_VERSION"),
        #[cfg(feature = "updater")]
        updates_enabled: tauri::Manager::state::<super::updates::UpdateService>(&_app).enabled(),
        #[cfg(not(feature = "updater"))]
        updates_enabled: false,
    })
}

#[tauri::command]
pub async fn save_settings(
    input: Preferences,
    data: tauri::State<'_, LocalData>,
    _app: tauri::AppHandle,
) -> Result<(), CommandError> {
    #[cfg(not(feature = "settings"))]
    {
        #[cfg(feature = "shortcut")]
        crate::desktop::shortcut(&_app, input.shortcut)?;
        *data.session.lock().unwrap_or_else(|e| e.into_inner()) = input;
    }
    #[cfg(feature = "settings")]
    {
        let path = data.settings_file.as_ref().ok_or(UNAVAILABLE)?;
        #[cfg(feature = "shortcut")]
        let previous = crate::desktop::shortcut(&_app, input.shortcut)?;
        let path = path.clone();
        tauri::async_runtime::spawn_blocking(move || settings::save(&path, input))
            .await
            .unwrap_or_else(|_| Err(std::io::ErrorKind::Other.into()))
            .map_err(|err| {
                #[cfg(feature = "shortcut")]
                let _ = crate::desktop::shortcut(&_app, previous);
                tracing::error!(kind = ?err.kind(), "failed to save settings");
                CommandError {
                    code: "SETTINGS_WRITE_FAILED",
                    message: "设置未保存，请检查配置目录权限和磁盘空间后重试。",
                }
            })?;
    }
    #[cfg(feature = "tray")]
    crate::desktop::translate_tray(&_app, input.locale);
    tracing::info!("settings saved");
    Ok(())
}
