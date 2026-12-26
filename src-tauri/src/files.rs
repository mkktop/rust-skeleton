use crate::commands::CommandError;
use serde::Serialize;
use std::{path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Ready,
    #[cfg(feature = "tasks")]
    Queued,
    #[cfg(feature = "tasks")]
    Running,
    #[cfg(feature = "tasks")]
    Cancelling,
    #[cfg(feature = "tasks")]
    Cancelled,
    #[cfg(feature = "tasks")]
    Done,
    #[cfg(feature = "tasks")]
    Failed,
}

#[derive(Clone, Serialize)]
pub struct Item {
    id: u64,
    name: String,
    size: u64,
    processed: u64,
    lines: u64,
    status: Status,
    #[serde(skip)]
    path: PathBuf,
}

#[derive(Default)]
pub struct Queue {
    items: Vec<Item>,
    next_id: u64,
}

type Files = Mutex<Queue>;
const MAX_FILES: usize = 64;

impl Queue {
    fn add(&mut self, paths: &[PathBuf]) -> usize {
        let before = self.items.len();
        for path in paths {
            if self.items.len() == MAX_FILES {
                break;
            }
            let Ok(meta) = path.metadata() else { continue };
            if !meta.is_file() || self.items.iter().any(|i| i.path == *path) {
                continue;
            }
            self.next_id += 1;
            self.items.push(Item {
                id: self.next_id,
                name: path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned(),
                size: meta.len(),
                processed: 0,
                lines: 0,
                status: Status::Ready,
                path: path.clone(),
            });
        }
        paths.len() - (self.items.len() - before)
    }
}

fn select(app: &AppHandle, paths: Vec<PathBuf>) {
    let files = app.state::<Files>();
    let skipped = files.lock().unwrap().add(&paths);
    let _ = app.emit_to("main", "files-selected", skipped);
}

pub fn setup(app: &AppHandle) {
    app.manage(Files::default());
    if let Some(window) = app.get_webview_window("main") {
        let handle = app.clone();
        window.on_window_event(move |event| {
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                let app = handle.clone();
                let paths = paths.clone();
                tauri::async_runtime::spawn_blocking(move || select(&app, paths));
            }
        });
    }
}

#[tauri::command]
pub async fn pick_files(app: AppHandle) -> Result<(), CommandError> {
    if let Some(chosen) = rfd::AsyncFileDialog::new().pick_files().await {
        select(
            &app,
            chosen
                .into_iter()
                .map(|file| file.path().to_owned())
                .collect(),
        );
    }
    Ok(())
}

#[tauri::command]
pub fn list_files(files: State<'_, Files>) -> Vec<Item> {
    files.lock().unwrap().items.clone()
}

#[tauri::command]
pub fn clear_files(files: State<'_, Files>) {
    let mut queue = files.lock().unwrap();
    #[cfg(feature = "tasks")]
    queue.items.retain(|i| {
        matches!(
            i.status,
            Status::Running | Status::Cancelling | Status::Queued
        )
    });
    #[cfg(not(feature = "tasks"))]
    queue.items.clear();
}

#[cfg(feature = "tasks")]
impl Queue {
    fn reserve(&mut self) -> Option<Item> {
        let running = self
            .items
            .iter()
            .filter(|i| matches!(i.status, Status::Running | Status::Cancelling))
            .count();
        if running >= 2 {
            return None;
        }
        let next = self.items.iter_mut().find(|i| i.status == Status::Queued)?;
        next.status = Status::Running;
        Some(next.clone())
    }

    fn cancel(&mut self, id: u64) {
        if let Some(item) = self.items.iter_mut().find(|i| i.id == id) {
            item.status = match item.status {
                Status::Queued => Status::Cancelled,
                Status::Running => Status::Cancelling,
                status => status,
            };
        }
    }
}

#[cfg(feature = "tasks")]
#[tauri::command]
pub fn cancel_task(files: State<'_, Files>, id: u64) {
    files.lock().unwrap().cancel(id);
}

#[cfg(feature = "tasks")]
#[tauri::command]
pub fn start_tasks(app: AppHandle, files: State<'_, Files>) {
    let mut queue = files.lock().unwrap();
    for item in &mut queue.items {
        if matches!(
            item.status,
            Status::Ready | Status::Failed | Status::Cancelled
        ) {
            item.status = Status::Queued;
            item.processed = 0;
        }
    }
    while let Some(job) = queue.reserve() {
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || worker(app, job));
    }
}

#[cfg(feature = "tasks")]
fn worker(app: AppHandle, mut job: Item) {
    let files = app.state::<Files>();
    loop {
        let result = std::fs::File::open(&job.path).and_then(|file| {
            let size = file.metadata()?.len();
            app_core::file_scan::scan(file, |count| {
                let mut queue = files.lock().unwrap();
                let Some(item) = queue.items.iter_mut().find(|i| i.id == job.id) else {
                    return false;
                };
                item.size = size;
                item.processed = count;
                item.status == Status::Running
            })
        });
        let mut queue = files.lock().unwrap();
        let Some(item) = queue.items.iter_mut().find(|i| i.id == job.id) else {
            return;
        };
        item.status = match result {
            _ if item.status == Status::Cancelling => Status::Cancelled,
            Ok(Some(lines)) => {
                item.lines = lines;
                Status::Done
            }
            Ok(None) => Status::Cancelled,
            Err(err) => {
                tracing::warn!(%err, "file scan failed");
                Status::Failed
            }
        };
        #[cfg(feature = "sqlite")]
        let summary = (item.status == Status::Done).then_some((item.processed, item.lines));
        let next = queue.reserve();
        #[cfg(feature = "notifications")]
        let finished = !queue
            .items
            .iter()
            .any(|i| matches!(i.status, Status::Running | Status::Cancelling));
        drop(queue);

        #[cfg(feature = "sqlite")]
        if let Some((bytes, lines)) = summary {
            if let Err(err) = history(&app).and_then(|db| record(&db, bytes, lines)) {
                tracing::warn!(?err, "failed to save task summary");
            }
            let _ = app.emit_to("main", "history-changed", ());
        }
        #[cfg(feature = "notifications")]
        if finished && crate::desktop::preferences(&app).notify_on_finish {
            let _ = crate::desktop::notify(&app, "文件任务已结束，请查看处理结果。");
        }
        let Some(next) = next else { break };
        job = next;
    }
}

#[cfg(feature = "sqlite")]
fn history(app: &AppHandle) -> rusqlite::Result<rusqlite::Connection> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|_| rusqlite::Error::InvalidPath(PathBuf::new()))?;
    std::fs::create_dir_all(&dir).map_err(|_| rusqlite::Error::InvalidPath(dir.clone()))?;
    let db = rusqlite::Connection::open(dir.join("tasks.sqlite3"))?;
    initialize(&db)?;
    Ok(db)
}

#[cfg(feature = "sqlite")]
fn initialize(db: &rusqlite::Connection) -> rusqlite::Result<()> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS scans (
        id INTEGER PRIMARY KEY, at TEXT DEFAULT CURRENT_TIMESTAMP, bytes INTEGER NOT NULL, lines INTEGER NOT NULL
    )")?;
    Ok(())
}

#[cfg(feature = "sqlite")]
fn record(db: &rusqlite::Connection, bytes: u64, lines: u64) -> rusqlite::Result<()> {
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO scans(bytes, lines) VALUES (?1, ?2)",
        (bytes, lines),
    )?;
    tx.execute(
        "DELETE FROM scans WHERE id NOT IN (SELECT id FROM scans ORDER BY id DESC LIMIT 50)",
        [],
    )?;
    tx.commit()
}

#[cfg(feature = "sqlite")]
#[tauri::command]
pub async fn recent_results(app: AppHandle) -> Result<Vec<(String, u64, u64)>, CommandError> {
    history(&app).and_then(|db| {
        let mut query = db.prepare("SELECT datetime(at, 'localtime'), bytes, lines FROM scans ORDER BY id DESC LIMIT 50")?;
        query.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?.collect()
    }).map_err(|_| CommandError { code: "HISTORY_READ", message: "暂时无法读取任务历史。" })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(feature = "sqlite")]
    #[test]
    fn history_keeps_last_fifty_summaries() {
        let db = rusqlite::Connection::open_in_memory().unwrap();
        initialize(&db).unwrap();
        for i in 1..=56 {
            record(&db, i, i * 2).unwrap();
        }
        let counts: (i64, i64, i64) = db
            .query_row(
                "SELECT count(*), min(bytes), max(lines) FROM scans",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(counts, (50, 7, 112));
    }
    #[test]
    fn rejects_folders_duplicates_and_missing_files() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("中文.txt");
        std::fs::write(&path, b"a\nb").unwrap();
        let mut q = Queue::default();
        assert_eq!(
            q.add(&[
                path.clone(),
                path,
                dir.path().to_owned(),
                dir.path().join("missing")
            ]),
            3
        );
        assert_eq!(q.items.len(), 1);
        assert_eq!(q.items[0].size, 3);
    }
    #[cfg(feature = "tasks")]
    #[test]
    fn bounds_parallelism_and_cancels_queued_or_running_jobs() {
        let files: Vec<_> = (0..3)
            .map(|_| tempfile::NamedTempFile::new().unwrap())
            .collect();
        let mut q = Queue::default();
        q.add(
            &files
                .iter()
                .map(|file| file.path().to_owned())
                .collect::<Vec<_>>(),
        );
        for i in &mut q.items {
            i.status = Status::Queued;
        }
        assert!(q.reserve().is_some());
        assert!(q.reserve().is_some());
        assert!(q.reserve().is_none());
        q.cancel(1);
        q.cancel(3);
        assert_eq!(q.items[0].status, Status::Cancelling);
        assert_eq!(q.items[2].status, Status::Cancelled);
    }
}
