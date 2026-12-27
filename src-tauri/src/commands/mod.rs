#[cfg(all(any(windows, target_os = "macos"), feature = "credentials"))]
pub mod credentials;
#[cfg(feature = "http-client")]
pub mod http;
pub mod settings;
// example:start
pub mod text_stats;
// example:end
#[cfg(feature = "settings-transfer")]
pub mod transfer;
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
pub mod transport;
#[cfg(feature = "multi-window")]
pub mod windows;
