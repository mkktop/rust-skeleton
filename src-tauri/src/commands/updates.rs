use super::CommandError;
use serde::Serialize;
mod source;
use source::{Failure, Source};
use tauri::{AppHandle, Manager, State, async_runtime::Mutex, ipc::Channel};
use tauri_plugin_updater::{Update, UpdaterExt};

const LIMIT: u64 = 256 * 1024 * 1024;

async fn read_installer(path: &std::path::Path) -> Option<Vec<u8>> {
    use tokio::io::AsyncReadExt;
    let file = tokio::fs::File::open(path).await.ok()?;
    let size = file.metadata().await.ok()?.len();
    if size == 0 || size > LIMIT {
        return None;
    }
    let mut bytes = Vec::with_capacity(size as usize);
    file.take(size).read_to_end(&mut bytes).await.ok()?;
    (bytes.len() as u64 == size).then_some(bytes)
}

pub struct UpdateService {
    sources: Vec<Source>,
    pending: Mutex<Option<Pending>>,
    cancel: tokio::sync::watch::Sender<()>,
}

struct Pending {
    release: Update,
    index: usize,
    verified: Option<tempfile::TempPath>,
}

impl UpdateService {
    pub fn init(app: &AppHandle) -> tauri::Result<Self> {
        let sources = app
            .config()
            .plugins
            .0
            .get("updater")
            .and_then(|config| config["endpoints"].as_array())
            .and_then(|items| {
                items
                    .iter()
                    .map(|v| Source::parse(v.as_str()?))
                    .collect::<Option<Vec<_>>>()
            })
            .unwrap_or_default();
        if !sources.is_empty() {
            app.plugin(tauri_plugin_updater::Builder::new().build())?;
        }
        Ok(Self {
            sources,
            pending: Mutex::default(),
            cancel: tokio::sync::watch::channel(()).0,
        })
    }

    pub fn enabled(&self) -> bool {
        !self.sources.is_empty()
    }
}

#[derive(Serialize)]
pub struct Release {
    version: String,
    notes: Option<String>,
    source: String,
}

#[derive(Clone, Serialize)]
pub struct Progress {
    pub(super) received: u64,
    pub(super) total: Option<u64>,
}

fn error(code: &'static str, message: &'static str) -> CommandError {
    CommandError { code, message }
}

fn busy() -> CommandError {
    error("UPDATE_BUSY", "已有更新任务正在运行。")
}

fn stale() -> CommandError {
    error("UPDATE_STALE", "更新状态已变化，请重新检查。")
}

// Both metadata and installer requests follow the same fail-closed policy.
async fn first_available<'a, T, F: Future<Output = Result<T, Failure>>>(
    sources: &'a [Source],
    mut attempt: impl FnMut(&'a Source) -> F,
) -> Result<(usize, T), Failure> {
    for (index, source) in sources.iter().enumerate() {
        match attempt(source).await {
            Ok(value) => return Ok((index, value)),
            Err(Failure::Offline) => continue,
            Err(Failure::Invalid) => return Err(Failure::Invalid),
        }
    }
    Err(Failure::Offline)
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    service: State<'_, UpdateService>,
    beta: bool,
) -> Result<Option<Release>, CommandError> {
    if !service.enabled() {
        return Err(error("UPDATE_DISABLED", "当前版本未配置更新源。"));
    }
    let mut slot = service.pending.try_lock().map_err(|_| busy())?;
    *slot = None;
    let exit_app = app.clone();
    let invalid = error(
        "UPDATE_SOURCE",
        "更新清单、版本通道或安装包地址与当前应用不匹配。",
    );
    let config = error("UPDATE_CONFIG", "更新源配置无效。");
    let updater = app
        .updater_builder()
        .on_before_exit(move || {
            exit_app.state::<crate::health::Health>().finish();
            exit_app.cleanup_before_exit();
        })
        .build()
        .map_err(|_| config)?;
    let client = super::transport::client().map_err(|_| config)?;
    let (index, data) = first_available(&service.sources, |source| {
        source.manifest(&client, beta, &app.config().identifier)
    })
    .await
    .map_err(|err| match err {
        Failure::Invalid => invalid,
        Failure::Offline => error(
            "UPDATE_CHECK",
            "无法获取该通道的版本信息，请检查网络或稍后重试。",
        ),
    })?;
    let source = &service.sources[index];
    // A valid no-update result is authoritative. Never retry a rejected manifest elsewhere.
    let Some(release) = updater.restore_update(data).map_err(|_| invalid)? else {
        return Ok(None);
    };
    if source.installer(&release.version).map_err(|_| invalid)? != release.download_url {
        return Err(invalid);
    }
    let info = Release {
        version: release.version.clone(),
        notes: release.body.clone(),
        source: source.label(),
    };
    *slot = Some(Pending {
        release,
        index,
        verified: None,
    });
    Ok(Some(info))
}

async fn transfer(
    source: &Source,
    client: &reqwest::Client,
    release: &Update,
    progress: &Channel<Progress>,
) -> Result<tempfile::TempPath, Failure> {
    use tokio::io::AsyncWriteExt;
    let mut response = source.download(client, &release.version).await?;
    let total = response.content_length();
    if total.is_some_and(|n| n > LIMIT) {
        return Err(Failure::Invalid);
    }
    let (tmp, path) = tempfile::NamedTempFile::new()
        .map_err(|_| Failure::Invalid)?
        .into_parts();
    let mut writer = tokio::fs::File::from_std(tmp);
    let mut received = 0;
    let mut meter = super::transport::Meter::new(0);
    while let Some(chunk) = response.chunk().await.map_err(|_| Failure::Offline)? {
        received += chunk.len() as u64;
        if received > LIMIT {
            return Err(Failure::Invalid);
        }
        writer
            .write_all(&chunk)
            .await
            .map_err(|_| Failure::Invalid)?;
        if meter.tick(received).await {
            let _ = progress.send(Progress { received, total });
        }
    }
    writer.flush().await.map_err(|_| Failure::Invalid)?;
    drop(writer);
    let _ = progress.send(Progress { received, total });
    // Every mirror must supply the exact version signed in the original manifest.
    let bytes = read_installer(&path).await.ok_or(Failure::Invalid)?;
    release.verify(&bytes).map_err(|_| Failure::Invalid)?;
    Ok(path)
}

#[tauri::command]
pub async fn download_update(
    version: String,
    progress: Channel<Progress>,
    service: State<'_, UpdateService>,
) -> Result<String, CommandError> {
    let mut slot = service.pending.try_lock().map_err(|_| busy())?;
    let pending = slot
        .as_mut()
        .filter(|p| p.release.version == version)
        .ok_or_else(stale)?;
    let mut cancel = service.cancel.subscribe();
    pending.verified = None;
    let failed = error(
        "UPDATE_DOWNLOAD",
        "下载或签名校验失败，未安装更新。请重新检查版本。",
    );
    let client = super::transport::client().map_err(|_| failed)?;
    let sources = &service.sources[pending.index..];
    let (index, path) = tokio::select! {
        biased;
        _ = cancel.changed() => return Err(error("UPDATE_CANCELLED","已取消下载。")),
        result = first_available(sources, |source| {
            let _ = progress.send(Progress { received:0,total:None });
            transfer(source,&client,&pending.release,&progress)
        }) => result.map_err(|_|failed)?,
    };
    pending.verified = Some(path);
    Ok(sources[index].label())
}

#[tauri::command]
pub fn cancel_update(service: State<'_, UpdateService>) {
    service.cancel.send_replace(());
}

#[tauri::command]
pub async fn install_update(
    _app: AppHandle,
    version: String,
    service: State<'_, UpdateService>,
) -> Result<(), CommandError> {
    // A loose development executable must never be treated as an installed bundle.
    #[cfg(target_os = "macos")]
    {
        let executable = std::env::current_exe().map_err(|_| stale())?;
        if !executable.parent().is_some_and(|path| {
            path.ends_with("Contents/MacOS")
                && path
                    .ancestors()
                    .nth(2)
                    .and_then(|p| p.extension())
                    .is_some_and(|ext| ext == "app")
        }) {
            return Err(error("UPDATE_INSTALL", "请先将应用安装到应用程序目录。"));
        }
    }
    let mut slot = service.pending.try_lock().map_err(|_| busy())?;
    let pending = slot
        .as_ref()
        .filter(|p| p.release.version == version)
        .ok_or_else(stale)?;
    let path = pending.verified.as_ref().ok_or_else(stale)?;
    let bytes = read_installer(path).await.ok_or_else(stale)?;
    pending.release.verify(&bytes).map_err(|_| stale())?;
    let _ = tokio::fs::remove_file(path).await;
    pending.release.install(bytes).map_err(|_| {
        tracing::error!("installer failed");
        error("UPDATE_INSTALL", "安装程序启动失败，请重新检查更新。")
    })?;
    *slot = None;
    #[cfg(target_os = "macos")]
    _app.request_restart();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fallback_only_on_unavailability() {
        let sources = ["primary", "backup"]
            .map(|name| Source::parse(&format!("https://{name}.example/latest.json")).unwrap());
        tauri::async_runtime::block_on(async {
            for (first, expected, attempts) in [
                (Err(Failure::Offline), Ok((1, Some(2))), 2),
                (Err(Failure::Invalid), Err(Failure::Invalid), 1),
                (Ok(None), Ok((0, None)), 1),
                (Ok(Some(1)), Ok((0, Some(1))), 1),
            ] {
                let mut results = [first, Ok(Some(2))].into_iter();
                let actual =
                    first_available(&sources, |_| std::future::ready(results.next().unwrap()))
                        .await;
                assert_eq!(actual, expected);
                assert_eq!(2 - results.len(), attempts);
            }
            assert_eq!(
                first_available(&sources, |_| std::future::ready(Err::<(), _>(
                    Failure::Offline
                )))
                .await,
                Err(Failure::Offline)
            );
        });
    }
}
