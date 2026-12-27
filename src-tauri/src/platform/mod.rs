#[cfg(feature = "sqlite")]
pub mod database;
pub mod settings;

#[cfg(feature = "logging")]
use std::path::Path;
use std::path::PathBuf;
#[cfg(any(feature = "logging", feature = "settings"))]
use tauri::Manager;
#[cfg(feature = "logging")]
use tracing_appender::rolling::{RollingFileAppender, Rotation};

pub struct LocalData {
    #[cfg(feature = "settings")]
    pub settings_file: Option<PathBuf>,
    #[cfg(not(feature = "settings"))]
    pub session: std::sync::Mutex<settings::Preferences>,
    pub log_dir: Option<PathBuf>,
}

impl LocalData {
    pub fn init(_app: &tauri::AppHandle) -> Self {
        #[cfg(any(feature = "logging", feature = "settings"))]
        let paths = _app.path();
        #[cfg(not(feature = "logging"))]
        let log_dir = None;
        #[cfg(feature = "logging")]
        let log_dir = paths.app_log_dir().ok().filter(|dir| start_logging(dir));
        tracing::info!(version = env!("CARGO_PKG_VERSION"), "application started");
        #[cfg(feature = "settings")]
        let settings_file = {
            paths
                .app_config_dir()
                .ok()
                .map(|dir| dir.join("settings.json"))
        };
        Self {
            #[cfg(not(feature = "settings"))]
            session: Default::default(),
            #[cfg(feature = "settings")]
            settings_file,
            log_dir,
        }
    }
}

#[cfg(feature = "logging")]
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
