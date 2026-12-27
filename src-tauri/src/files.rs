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
    Paused,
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
    #[cfg(feature = "tasks")]
    #[serde(skip)]
    control: std::sync::Arc<app_core::task::Control>,
}

#[derive(Default)]
pub struct Queue {
    items: Vec<Item>,
    next_id: u64,
}

type Files = Mutex<Queue>;
const MAX_FILES: usize = 64;

// Files on removable and network drives may take seconds to stat.
// Do this on the worker, before locking the queue shared with the UI.
fn inspect(paths: &[PathBuf]) -> Vec<(&PathBuf, u64)> {
    paths
        .iter()
        .filter_map(|path| {
            let meta = path.metadata().ok()?;
            meta.is_file().then_some((path, meta.len()))
        })
        .take(MAX_FILES * 2)
        .collect()
}

impl Queue {
    fn add(&mut self, paths: &[(&PathBuf, u64)]) -> usize {
        let before = self.items.len();
        for &(path, size) in paths {
            if self.items.len() == MAX_FILES {
                break;
            }
            if self.items.iter().any(|i| i.path == *path) {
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
                size,
                processed: 0,
                lines: 0,
                status: Status::Ready,
                path: path.clone(),
                #[cfg(feature = "tasks")]
                control: Default::default(),
            });
        }
        self.items.len() - before
    }
}

fn select(app: &AppHandle, paths: Vec<PathBuf>, unreadable: usize) {
    let files = app.state::<Files>();
    let candidates = inspect(&paths);
    let skipped = unreadable + paths.len() - files.lock().unwrap().add(&candidates);
    let _ = app.emit_to("main", "files-selected", skipped);
}

pub fn setup(app: &AppHandle) {
    app.manage(Files::default());
    #[cfg(feature = "sqlite")]
    app.manage(History::default());
    if let Some(window) = app.get_webview_window("main") {
        let handle = app.clone();
        window.on_window_event(move |event| {
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                let app = handle.clone();
                let paths = paths.clone();
                tauri::async_runtime::spawn_blocking(move || select(&app, paths, 0));
            }
        });
    }
}

#[tauri::command]
pub async fn pick_files(app: AppHandle) -> Result<(), CommandError> {
    if let Some(chosen) = rfd::AsyncFileDialog::new().pick_files().await {
        tauri::async_runtime::spawn_blocking(move || {
            select(
                &app,
                chosen
                    .into_iter()
                    .map(|file| file.path().to_owned())
                    .collect(),
                0,
            )
        })
        .await
        .map_err(|_| CommandError {
            code: "FILE_IO",
            message: "读取文件列表失败。",
        })?;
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
            Status::Running | Status::Paused | Status::Cancelling | Status::Queued
        )
    });
    #[cfg(not(feature = "tasks"))]
    queue.items.clear();
}

#[cfg(feature = "tasks")]
impl Queue {
    fn reserve(&mut self) -> Option<Item> {
        use app_core::task::{Slot, next};
        let next = next(&mut self.items, 2, |item| match item.status {
            Status::Running | Status::Paused | Status::Cancelling => Slot::Occupied,
            Status::Queued => Slot::Waiting,
            _ => Slot::Idle,
        })?;
        next.status = Status::Running;
        Some(next.clone())
    }

    fn cancel(&mut self, id: u64) {
        if let Some(item) = self.items.iter_mut().find(|i| i.id == id) {
            item.status = match item.status {
                Status::Queued => Status::Cancelled,
                Status::Running | Status::Paused => {
                    item.control.cancel();
                    Status::Cancelling
                }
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
pub fn pause_task(files: State<'_, Files>, id: u64, paused: bool) {
    if let Some(item) = files.lock().unwrap().items.iter_mut().find(|i| i.id == id)
        && matches!(item.status, Status::Running | Status::Paused)
    {
        item.control.pause(paused);
        item.status = if paused {
            Status::Paused
        } else {
            Status::Running
        };
    }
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
            item.control = Default::default();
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
        use std::time::{Duration, Instant};
        let mut last = Instant::now();
        let mut processed = 0;
        let result = std::fs::File::open(&job.path).and_then(|file| {
            job.size = file.metadata()?.len();
            app_core::file_scan::scan(file, |count| {
                if !job.control.checkpoint() {
                    return false;
                }
                processed = count;
                if last.elapsed() >= Duration::from_millis(150) {
                    last = Instant::now();
                    let mut queue = files.lock().unwrap();
                    if let Some(item) = queue.items.iter_mut().find(|i| i.id == job.id) {
                        item.size = job.size;
                        item.processed = count;
                        let update = item.clone();
                        drop(queue);
                        let _ = app.emit_to("main", "task-progress", update);
                    }
                }
                true
            })
        });
        let mut queue = files.lock().unwrap();
        let Some(item) = queue.items.iter_mut().find(|i| i.id == job.id) else {
            return;
        };
        item.size = job.size;
        item.processed = processed;
        item.status = match result {
            _ if item.status == Status::Cancelling => Status::Cancelled,
            Ok(Some(lines)) => {
                item.lines = lines;
                Status::Done
            }
            Ok(None) => Status::Cancelled,
            Err(_) => {
                tracing::warn!("file scan failed");
                Status::Failed
            }
        };
        #[cfg(feature = "sqlite")]
        let summary = (item.status == Status::Done).then_some((item.processed, item.lines));
        let next = queue.reserve();
        #[cfg(feature = "notifications")]
        let finished = !queue.items.iter().any(|i| {
            matches!(
                i.status,
                Status::Running | Status::Paused | Status::Cancelling
            )
        });
        drop(queue);
        let _ = app.emit_to("main", "tasks-changed", ());

        #[cfg(feature = "sqlite")]
        if let Some((bytes, lines)) = summary {
            if with_history(&app, |db| record(db, bytes, lines)).is_err() {
                tracing::warn!("failed to save task summary");
            }
            let _ = app.emit_to("main", "history-changed", ());
        }
        #[cfg(feature = "notifications")]
        if finished && crate::desktop::preferences(&app).notify_on_finish {
            let _ = crate::desktop::notify(
                &app,
                "文件任务已结束，请查看处理结果。",
                "File tasks finished. View the results in the app.",
            );
        }
        let Some(next) = next else { break };
        job = next;
    }
}

#[cfg(feature = "sqlite")]
type History = Mutex<Option<rusqlite::Connection>>;

#[cfg(feature = "sqlite")]
fn with_history<T>(
    app: &AppHandle,
    f: impl FnOnce(&rusqlite::Connection) -> rusqlite::Result<T>,
) -> rusqlite::Result<T> {
    let handle = app.state::<History>();
    let mut slot = handle.lock().map_err(|_| rusqlite::Error::InvalidQuery)?;
    if slot.is_none() {
        *slot = Some(history(app)?);
    }
    f(slot.as_ref().unwrap())
}

#[cfg(feature = "sqlite")]
fn history(app: &AppHandle) -> rusqlite::Result<rusqlite::Connection> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|_| rusqlite::Error::InvalidPath(PathBuf::new()))?;
    std::fs::create_dir_all(&dir).map_err(|_| rusqlite::Error::InvalidPath(dir.clone()))?;
    let db = rusqlite::Connection::open(dir.join("tasks.sqlite3"))?;
    crate::platform::database::initialize(&db)?;
    Ok(db)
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
    tauri::async_runtime::spawn_blocking(move || with_history(&app, |db| {
        let mut query = db.prepare("SELECT datetime(at, 'localtime'), bytes, lines FROM scans ORDER BY id DESC LIMIT 50")?;
        query.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?.collect()
    })).await.ok().and_then(Result::ok).ok_or(CommandError { code: "HISTORY_READ", message: "暂时无法读取任务历史。" })
}

#[cfg(feature = "file-tools")]
const IO_ERROR: CommandError = CommandError {
    code: "FILE_IO",
    message: "文件操作失败，请检查目标目录。",
};

// Skip and count protected subfolders, such as System Volume Information, rather than
// rejecting the whole selection. An unreadable root or an exhausted budget still fails.
#[cfg(feature = "file-tools")]
fn walk(root: PathBuf, mut budget: usize) -> Option<(Vec<PathBuf>, usize)> {
    let (mut paths, mut unreadable) = (Vec::new(), 0);
    let mut entered = false;
    let mut stack = vec![root];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(dir) else {
            if !entered {
                return None;
            }
            unreadable += 1;
            continue;
        };
        entered = true;
        for entry in entries {
            match entry.and_then(|entry| Ok((entry.path(), entry.file_type()?))) {
                Ok((path, kind)) if kind.is_dir() => stack.push(path),
                Ok((path, kind)) if kind.is_file() => paths.push(path),
                Ok(_) => (),
                Err(_) => unreadable += 1,
            }
            budget -= 1;
            if budget == 0 {
                return None;
            }
        }
    }
    Some((paths, unreadable))
}

#[cfg(feature = "file-tools")]
#[tauri::command]
pub async fn pick_folder(app: AppHandle) -> Result<(), CommandError> {
    let Some(folder) = rfd::AsyncFileDialog::new().pick_folder().await else {
        return Ok(());
    };
    tauri::async_runtime::spawn_blocking(move || {
        let (paths, unreadable) = walk(folder.path().to_owned(), 10000).ok_or(IO_ERROR)?;
        select(&app, paths, unreadable);
        Ok(())
    })
    .await
    .map_err(|_| IO_ERROR)?
}

#[cfg(feature = "file-tools")]
#[tauri::command]
pub async fn copy_files(files: State<'_, Files>) -> Result<Option<usize>, CommandError> {
    let items = files.lock().unwrap().items.clone();
    let Some(dir) = rfd::AsyncFileDialog::new().pick_folder().await else {
        return Ok(None);
    };
    tauri::async_runtime::spawn_blocking(move || {
        let mut count = 0;
        for item in items {
            let mut input = std::fs::File::open(item.path).map_err(|_| IO_ERROR)?;
            let mut temp = tempfile::NamedTempFile::new_in(dir.path()).map_err(|_| IO_ERROR)?;
            std::io::copy(&mut input, &mut temp).map_err(|_| IO_ERROR)?;
            match temp.persist_noclobber(dir.path().join(item.name)) {
                Ok(_) => count += 1,
                Err(e) if e.error.kind() == std::io::ErrorKind::AlreadyExists => (),
                Err(_) => return Err(IO_ERROR),
            }
        }
        Ok(Some(count))
    })
    .await
    .map_err(|_| IO_ERROR)?
}

#[cfg(feature = "sqlite")]
#[tauri::command]
pub async fn records(
    app: AppHandle,
    action: String,
    key: String,
    value: String,
) -> Result<Vec<(String, String)>, CommandError> {
    tauri::async_runtime::spawn_blocking(move || {
        with_history(&app, |db| {
            crate::platform::database::records(db, &action, &key, &value)
        })
    })
    .await
    .ok()
    .and_then(Result::ok)
    .ok_or(CommandError {
        code: "DATABASE",
        message: "数据库操作失败，请检查数据长度和目录权限。",
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(feature = "file-tools")]
    #[test]
    fn folder_walk_is_recursive_bounded_and_survives_protected_subfolders() {
        let dir = tempfile::tempdir().unwrap();
        let nested = dir.path().join("a/b");
        std::fs::create_dir_all(&nested).unwrap();
        std::fs::write(nested.join("one.txt"), "1").unwrap();
        std::fs::write(dir.path().join("two.txt"), "2").unwrap();
        let (paths, unreadable) = walk(dir.path().to_owned(), 100).unwrap();
        assert_eq!((paths.len(), unreadable), (2, 0));
        assert!(walk(dir.path().to_owned(), 4).is_none());
        assert!(walk(dir.path().join("missing"), 100).is_none());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let locked = dir.path().join("a");
            std::fs::set_permissions(&locked, PermissionsExt::from_mode(0o000)).unwrap();
            // Root ignores directory permissions.
            let blocked = std::fs::read_dir(&locked).is_err();
            let result = walk(dir.path().to_owned(), 100).unwrap();
            std::fs::set_permissions(&locked, PermissionsExt::from_mode(0o755)).unwrap();
            assert_eq!(
                (result.0.len(), result.1),
                if blocked { (1, 1) } else { (2, 0) }
            );
        }
    }
    #[cfg(feature = "sqlite")]
    #[test]
    fn history_keeps_last_fifty_summaries() {
        let db = rusqlite::Connection::open_in_memory().unwrap();
        crate::platform::database::initialize(&db).unwrap();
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
            q.add(&inspect(&[
                path.clone(),
                path,
                dir.path().to_owned(),
                dir.path().join("missing")
            ])),
            1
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
        q.add(&inspect(
            &files
                .iter()
                .map(|file| file.path().to_owned())
                .collect::<Vec<_>>(),
        ));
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
