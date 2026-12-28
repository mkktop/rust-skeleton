use serde::Serialize;

#[derive(Clone, Serialize)]
pub struct Progress {
    pub(super) received: u64,
    pub(super) total: Option<u64>,
}
