use super::CommandError;
use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Manager, State, Url, async_runtime::Mutex, ipc::Channel};
use tauri_plugin_updater::{Update, UpdaterExt};

pub struct UpdateService {
    endpoint: Option<Url>,
    pending: Mutex<Option<Pending>>,
}

struct Pending {
    release: Update,
    verified: Option<Vec<u8>>,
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
    received: u64,
    total: Option<u64>,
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

#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
const ARTIFACT: &str = "darwin-aarch64.app.tar.gz";
#[cfg(not(all(target_os = "macos", target_arch = "aarch64")))]
const ARTIFACT: &str = "windows-x86_64-setup.exe";

fn expected_artifact(endpoint: &Url, url: &Url, version: &str) -> bool {
    cfg!(any(
        all(target_os = "macos", target_arch = "aarch64"),
        all(windows, target_arch = "x86_64")
    )) && endpoint.scheme() == "https"
        && endpoint
            .join(&format!("releases/{version}/{ARTIFACT}"))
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
    let mut received = 0;
    pending.verified = None;
    let bytes = pending
        .release
        .download(
            |len, total| {
                received += len as u64;
                let _ = progress.send(Progress { received, total });
            },
            || {},
        )
        .await
        .map_err(|_| {
            tracing::warn!("update download or verification failed");
            error(
                "UPDATE_DOWNLOAD",
                "下载或签名校验失败，未安装更新。请重新检查版本。",
            )
        })?;
    pending.verified = Some(bytes);
    Ok(())
}

#[tauri::command]
pub async fn install_update(
    _app: AppHandle,
    version: String,
    service: State<'_, UpdateService>,
) -> Result<(), CommandError> {
    let mut slot = service.pending.try_lock().map_err(|_| busy())?;
    let pending = slot
        .as_ref()
        .filter(|p| p.release.version == version)
        .ok_or_else(stale)?;
    let bytes = pending.verified.as_ref().ok_or_else(stale)?;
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
    fn restricts_artifacts_to_the_configured_project_and_version() {
        let endpoint = Url::parse("https://updates.example.org/project/latest.json").unwrap();
        let url = endpoint
            .join(&format!("releases/1.2.3/{ARTIFACT}"))
            .unwrap();
        assert_eq!(
            expected_artifact(&endpoint, &url, "1.2.3"),
            cfg!(any(
                all(windows, target_arch = "x86_64"),
                all(target_os = "macos", target_arch = "aarch64")
            ))
        );
        for name in [
            "windows-x86_64-setup.exe",
            "darwin-aarch64.app.tar.gz",
            "other.dmg",
        ] {
            if name != ARTIFACT {
                let other = endpoint.join(&format!("releases/1.2.3/{name}")).unwrap();
                assert!(!expected_artifact(&endpoint, &other, "1.2.3"));
            }
        }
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
