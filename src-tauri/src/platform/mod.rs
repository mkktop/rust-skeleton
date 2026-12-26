#[cfg(feature = "sqlite")]
pub mod database;
pub mod settings;

use std::path::{Path, PathBuf};
use tauri::Manager;
use tracing_appender::rolling::{RollingFileAppender, Rotation};

pub struct LocalData {
    pub settings_file: Option<PathBuf>,
    pub log_dir: Option<PathBuf>,
}

impl LocalData {
    pub fn init(app: &tauri::AppHandle) -> Self {
        let paths = app.path();
        let log_dir = paths.app_log_dir().ok().filter(|dir| start_logging(dir));
        tracing::info!(version = env!("CARGO_PKG_VERSION"), "application started");
        Self {
            settings_file: paths
                .app_config_dir()
                .ok()
                .map(|dir| dir.join("settings.json")),
            log_dir,
        }
    }
}

fn start_logging(dir: &Path) -> bool {
    let Ok(writer) = RollingFileAppender::builder()
        .rotation(Rotation::DAILY)
        .filename_prefix("desktop")
        .filename_suffix("log")
        .max_log_files(7)
        .build(dir)
    else {
        return false;
    };
    use tracing_subscriber::{filter::Targets, prelude::*};
    let target = module_path!().split("::").next().unwrap_or_default();
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::fmt::layer()
                .with_ansi(false)
                .with_writer(writer)
                .with_filter(Targets::new().with_target(target, tracing::Level::INFO)),
        )
        .try_init()
        .is_ok()
}
