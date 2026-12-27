#[cfg(all(any(windows, target_os = "macos"), feature = "credentials"))]
pub mod credentials;
#[cfg(feature = "http-client")]
pub mod http;
#[cfg(any(feature = "downloads", feature = "updater"))]
pub mod progress;
pub mod settings;
// example:start
pub mod text_stats;
// example:end
#[cfg(feature = "settings-transfer")]
pub mod transfer;
#[cfg(feature = "updater")]
pub mod updates;

#[derive(Clone, Copy, Debug, serde::Serialize)]
pub struct CommandError {
    pub code: &'static str,
    pub message: &'static str,
}
#[cfg(feature = "downloads")]
pub mod downloads;
#[cfg(feature = "serial")]
pub mod serial;
#[cfg(feature = "websocket")]
pub mod socket;
#[cfg(any(feature = "updater", feature = "http-client", feature = "websocket"))]
pub mod transport;
#[cfg(feature = "multi-window")]
pub mod windows;
