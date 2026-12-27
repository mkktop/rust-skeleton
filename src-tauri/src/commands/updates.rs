use super::CommandError;
use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Manager, State, Url, async_runtime::Mutex, ipc::Channel};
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
    endpoint: Option<Url>,
    pending: Mutex<Option<Pending>>,
    cancel: tokio::sync::watch::Sender<()>,
}

struct Pending {
    release: Update,
    verified: Option<tempfile::TempPath>,
}

impl UpdateService {
    pub fn init(app: &AppHandle) -> tauri::Result<Self> {
        let endpoint = app
            .config()
            .plugins
            .0
            .get("updater")
            .and_then(|config| config["endpoints"][0].as_str())
            .and_then(|url| Url::parse(url).ok())
            .filter(|url| url.scheme() == "https");
        if endpoint.is_some() {
            app.plugin(tauri_plugin_updater::Builder::new().build())?;
        }
        Ok(Self {
            endpoint,
            pending: Mutex::default(),
            cancel: tokio::sync::watch::channel(()).0,
        })
    }

    pub fn enabled(&self) -> bool {
        self.endpoint.is_some()
    }
}

#[derive(Serialize)]
pub struct Release {
    version: String,
    notes: Option<String>,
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

fn expected_artifact(endpoint: &Url, url: &Url, version: &str) -> bool {
    endpoint.scheme() == "https"
        && endpoint
            .join(&format!("releases/{version}/windows-x86_64-setup.exe"))
            .is_ok_and(|expected| expected == *url)
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    service: State<'_, UpdateService>,
) -> Result<Option<Release>, CommandError> {
    let endpoint = service
        .endpoint
        .as_ref()
        .ok_or_else(|| error("UPDATE_DISABLED", "当前版本未配置更新源。"))?;
    let mut slot = service.pending.try_lock().map_err(|_| busy())?;
    *slot = None;
    let exit_app = app.clone();
    let updater = app
        .updater_builder()
        .on_before_exit(move || {
            exit_app.state::<crate::health::Health>().finish();
            exit_app.cleanup_before_exit();
        })
        .timeout(Duration::from_secs(15))
        .configure_client(|client| client.redirect(reqwest::redirect::Policy::none()))
        .build()
        .map_err(|_| error("UPDATE_CONFIG", "更新源配置无效。"))?;
    let Some(mut release) = updater.check().await.map_err(|_| {
        tracing::warn!("update check failed");
        error("UPDATE_CHECK", "无法获取版本信息，请检查网络或稍后重试。")
    })?
    else {
        return Ok(None);
    };

    if !expected_artifact(endpoint, &release.download_url, &release.version) {
        return Err(error("UPDATE_SOURCE", "安装包地址与更新源不匹配。"));
    }
    release.timeout = Some(Duration::from_secs(300));
    let info = Release {
        version: release.version.clone(),
        notes: release.body.clone(),
    };
    *slot = Some(Pending {
        release,
        verified: None,
    });
    Ok(Some(info))
}

#[tauri::command]
pub async fn download_update(
    version: String,
    progress: Channel<Progress>,
    service: State<'_, UpdateService>,
) -> Result<(), CommandError> {
    let mut slot = service.pending.try_lock().map_err(|_| busy())?;
    let pending = slot
        .as_mut()
        .filter(|p| p.release.version == version)
        .ok_or_else(stale)?;
    use tokio::io::AsyncWriteExt;
    let mut cancel = service.cancel.subscribe();
    pending.verified = None;
    let release = &pending.release;
    let failed = error(
        "UPDATE_DOWNLOAD",
        "下载或签名校验失败，未安装更新。请重新检查版本。",
    );
    let transfer = async {
        let request = super::transport::client()
            .ok()?
            .get(release.download_url.clone())
            .headers(release.headers.clone())
            .timeout(Duration::from_secs(300));
        let mut response = super::transport::get(request).await.ok()?;
        let total = response.content_length();
        if response.status() != 200 || total.is_some_and(|n| n > LIMIT) {
            return None;
        }
        let (tmp, path) = tempfile::NamedTempFile::new().ok()?.into_parts();
        let mut writer = tokio::fs::File::from_std(tmp);
        let mut received = 0;
        let mut meter = super::transport::Meter::new(0);
        while let Some(chunk) = response.chunk().await.ok()? {
            received += chunk.len() as u64;
            if received > LIMIT {
                return None;
            }
            writer.write_all(&chunk).await.ok()?;
            if meter.tick(received).await {
                let _ = progress.send(Progress { received, total });
            }
        }
        writer.flush().await.ok()?;
        drop(writer);
        let _ = progress.send(Progress { received, total });
        // The official updater requires contiguous bytes during signature verification.
        let bytes = read_installer(&path).await?;
        release.verify(&bytes).ok()?;
        Some(path)
    };
    let path = tokio::select! {
        _ = cancel.changed() => return Err(error("UPDATE_CANCELLED", "已取消下载。")),
        result = transfer => result.ok_or(failed)?,
    };
    pending.verified = Some(path);
    Ok(())
}

#[tauri::command]
pub fn cancel_update(service: State<'_, UpdateService>) {
    service.cancel.send_replace(());
}

#[tauri::command]
pub async fn install_update(
    version: String,
    service: State<'_, UpdateService>,
) -> Result<(), CommandError> {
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
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restricts_artifacts_to_the_configured_project_and_version() {
        let endpoint = Url::parse("https://updates.example.org/project/latest.json").unwrap();
        let url = endpoint
            .join("releases/1.2.3/windows-x86_64-setup.exe")
            .unwrap();
        assert!(expected_artifact(&endpoint, &url, "1.2.3"));
        assert!(!expected_artifact(&endpoint, &url, "1.2.4"));
        for bad in [
            "http://updates.example.org",
            "https://other.example.org",
            "https://updates.example.org/other",
        ] {
            let other = Url::parse(&format!("{bad}/latest.json")).unwrap();
            assert!(!expected_artifact(&other, &url, "1.2.3"));
        }
    }
}
