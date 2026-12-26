#[cfg(all(any(windows, target_os = "macos"), feature = "credentials"))]
pub mod credentials;
#[cfg(feature = "http-client")]
pub mod http;
pub mod settings;
pub mod text_stats;
#[cfg(feature = "settings-transfer")]
pub mod transfer;
pub mod updates;

#[derive(Debug, serde::Serialize)]
pub struct CommandError {
    pub code: &'static str,
    pub message: &'static str,
}
