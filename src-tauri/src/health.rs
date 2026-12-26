use crate::commands::CommandError;
use serde::{Deserialize, Serialize};
use std::{
    collections::VecDeque,
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, OnceLock},
    time::{Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, State};
use tempfile::NamedTempFile;

const MAX_EVENTS: usize = 32;
const EXPORT_ERROR: CommandError = CommandError {
    code: "DIAGNOSTIC_EXPORT",
    message: "无法导出报告，请选择新的 JSON 文件并检查目录权限。",
};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum FrontendFault {
    Vue,
    Script,
    Rejection,
    Startup,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
enum Kind {
    RustPanic,
    Interrupted,
    Frontend(FrontendFault),
}

// No arbitrary message, path, URL, stack trace or user supplied data is accepted.
#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Event {
    time_unix: u64,
    kind: Kind,
    line: Option<u32>,
}

struct Recorder {
    file: Option<PathBuf>,
    recent: Mutex<VecDeque<Event>>,
}

impl Recorder {
    fn open(file: Option<PathBuf>) -> Self {
        let mut recent = file
            .as_ref()
            .and_then(|path| {
                let reader = File::open(path).ok()?.take(16384);
                serde_json::from_reader::<_, VecDeque<Event>>(reader).ok()
            })
            .unwrap_or_default();
        recent.truncate(MAX_EVENTS);
        Self {
            file,
            recent: Mutex::new(recent),
        }
    }

    fn record(&self, kind: Kind, line: Option<u32>) {
        // Panic hooks must not block if the current thread was writing a report.
        let Ok(mut recent) = self.recent.try_lock() else {
            return;
        };
        let time_unix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        if recent
            .front()
            .is_some_and(|item| item.kind == kind && item.time_unix == time_unix)
        {
            return;
        }
        recent.push_front(Event {
            time_unix,
            kind,
            line,
        });
        recent.truncate(MAX_EVENTS);
        if let Some(path) = &self.file {
            let _ = write_json(path, &*recent, true);
        }
    }
}

fn write_json(path: &Path, value: &impl Serialize, replace: bool) -> io::Result<()> {
    let mut tmp = NamedTempFile::new_in(path.parent().ok_or(io::ErrorKind::InvalidInput)?)?;
    serde_json::to_writer_pretty(&mut tmp, value)?;
    tmp.as_file().sync_all()?;
    if replace {
        tmp.persist(path)?;
    } else {
        tmp.persist_noclobber(path)?;
    }
    Ok(())
}

// An open file lock distinguishes a live process from an abandoned session.
// Never truncate a marker until this process owns the lock.
fn start_session(path: &Path) -> io::Result<(File, bool)> {
    let mut file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(path)?;
    file.try_lock()?;
    let interrupted = file.metadata()?.len() != 0;
    file.write_all(b"1")?;
    file.sync_all()?;
    Ok((file, interrupted))
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Startup {
    safe_mode: bool,
    interrupted: bool,
    tracked: bool,
}

pub struct Health {
    start: Instant,
    ready: OnceLock<u64>,
    session: Option<File>,
    info: Startup,
    recorder: Arc<Recorder>,
}

impl Health {
    pub fn begin(id: &str) -> Self {
        let start = Instant::now();
        let requested = std::env::args_os().skip(1).any(|arg| arg == "--safe-mode");
        let dir = dirs::data_local_dir()
            .map(|base| base.join(id))
            .filter(|dir| fs::create_dir_all(dir).is_ok());
        // Tauri's development watcher force-stops the previous process on rebuild.
        let active = dir
            .as_ref()
            .filter(|_| !cfg!(debug_assertions))
            .and_then(|dir| start_session(&dir.join("session.lock")).ok());
        let interrupted = active.as_ref().is_some_and(|(_, stale)| *stale);
        let recorder = Arc::new(Recorder::open(
            dir.map(|p| p.join("diagnostic-events.json")),
        ));
        if interrupted {
            recorder.record(Kind::Interrupted, None);
        }
        let hook = Arc::clone(&recorder);
        let previous = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |panic| {
            hook.record(Kind::RustPanic, panic.location().map(|at| at.line()));
            if cfg!(debug_assertions) {
                previous(panic);
            }
        }));
        Self {
            start,
            ready: OnceLock::new(),
            info: Startup {
                safe_mode: requested || interrupted,
                interrupted,
                tracked: active.is_some(),
            },
            session: active.map(|(file, _)| file),
            recorder,
        }
    }

    pub fn safe_mode(&self) -> bool {
        self.info.safe_mode
    }

    pub fn finish(&self) {
        if let Some(file) = &self.session {
            let _ = file.set_len(0).and_then(|_| file.sync_all());
        }
    }
}

#[tauri::command]
pub fn startup_info(health: State<'_, Health>) -> Startup {
    health.info
}

#[tauri::command]
pub fn ui_ready(health: State<'_, Health>) {
    health
        .ready
        .get_or_init(|| health.start.elapsed().as_millis() as u64);
}

#[tauri::command]
pub fn report_fault(health: State<'_, Health>, kind: FrontendFault) {
    health.recorder.record(Kind::Frontend(kind), None);
}

#[tauri::command]
pub fn close_recovery(app: tauri::AppHandle) {
    if app.state::<Health>().safe_mode() {
        app.exit(0);
    }
}

#[tauri::command]
pub async fn export_diagnostics(health: State<'_, Health>) -> Result<bool, CommandError> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("JSON", &["json"])
        .set_file_name("diagnostics.json")
        .save_file()
        .await
    else {
        return Ok(false);
    };
    let path = file.path();
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
    {
        return Err(EXPORT_ERROR);
    }
    let events = health
        .recorder
        .recent
        .lock()
        .map_err(|_| EXPORT_ERROR)?
        .clone();
    let report = serde_json::json!({
        "schema": 1,
        "version": env!("CARGO_PKG_VERSION"),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "debug": cfg!(debug_assertions),
        "startup": health.info,
        "uiReadyMs": health.ready.get(),
        "uptimeSeconds": health.start.elapsed().as_secs(),
        "events": events,
    });
    write_json(path, &report, false).map_err(|_| EXPORT_ERROR)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locked_running_interrupted_and_clean_exits() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("session.lock");
        let (first, stale) = start_session(&path).unwrap();
        assert!(!stale);
        assert!(start_session(&path).is_err());
        drop(first);
        let (next, stale) = start_session(&path).unwrap();
        assert!(stale);
        next.set_len(0).unwrap();
        drop(next);
        assert!(!start_session(&path).unwrap().1);
    }

    #[test]
    fn events_are_typed_bounded_and_never_copy_arbitrary_text() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("events.json");
        fs::write(
            &path,
            r#"[{"timeUnix":2,"kind":"rustPanic","line":7,"input":"private-value"}]"#,
        )
        .unwrap();
        let recorder = Recorder::open(Some(path.clone()));
        assert!(recorder.recent.lock().unwrap().is_empty());
        for i in 0..40 {
            recorder.record(
                if i % 2 == 0 {
                    Kind::RustPanic
                } else {
                    Kind::Frontend(FrontendFault::Vue)
                },
                Some(i),
            );
        }
        let saved = Recorder::open(Some(path.clone()));
        let recent = saved.recent.lock().unwrap();
        assert_eq!(recent.len(), MAX_EVENTS);
        assert_eq!(recent.front().unwrap().line, Some(39));
        assert!(!fs::read_to_string(&path).unwrap().contains("private-value"));
        assert!(write_json(&path, &"different", false).is_err());
        assert!(serde_json::from_str::<FrontendFault>(r#""raw error message""#).is_err());
    }
}
