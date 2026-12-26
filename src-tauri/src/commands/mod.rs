pub mod settings;
pub mod text_stats;
pub mod updates;

#[derive(Debug, serde::Serialize)]
pub struct CommandError {
    pub code: &'static str,
    pub message: &'static str,
}
