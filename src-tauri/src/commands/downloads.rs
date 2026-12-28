use super::{
    CommandError,
    http::endpoint,
    progress::Progress,
    transport::{self, Meter},
};
use app_core::download::{file_name, range_total};
use reqwest::{Url, header};
use std::{path::PathBuf, sync::OnceLock};
use tauri::ipc::Channel;
use tokio::{
    io::AsyncWriteExt,
    sync::{Mutex, Semaphore, watch},
};

const FAILED: CommandError = CommandError {
    code: "TRANSFER",
    message: "下载未完成，请检查网络、目标路径或剩余空间。",
};
const EXISTS: CommandError = CommandError {
    code: "DOWNLOAD_EXISTS",
    message: "文件已存在，请使用新的文件名。",
};
const LIMIT: u64 = 8 * 1024 * 1024 * 1024;
static SLOTS: Semaphore = Semaphore::const_new(3);

struct Partial {
    file: tempfile::NamedTempFile,
    destination: PathBuf,
    etag: Option<String>,
}

struct Job {
    url: Url,
    partial: Mutex<Option<Partial>>,
    stop: watch::Sender<bool>,
}

fn jobs() -> &'static [Job] {
    static JOBS: OnceLock<Vec<Job>> = OnceLock::new();
    JOBS.get_or_init(|| {
        option_env!("APP_DOWNLOAD_URLS")
            .unwrap_or_default()
            .split(',')
            .filter_map(|value| endpoint(value.trim()))
            .take(32)
            .map(|url| Job {
                url,
                partial: Mutex::default(),
                stop: watch::channel(false).0,
            })
            .collect()
    })
}

#[tauri::command]
pub fn download_sources() -> Vec<String> {
    jobs().iter().map(|job| job.url.to_string()).collect()
}

#[tauri::command]
pub fn stop_download(id: usize, discard: bool) -> Result<(), CommandError> {
    let job = jobs().get(id).ok_or(FAILED)?;
    job.stop.send_replace(discard);
    if discard && let Ok(mut slot) = job.partial.try_lock() {
        *slot = None;
    }
    Ok(())
}

async fn transfer(
    job: &Job,
    part: &mut Partial,
    speed: u32,
    progress: &Channel<Progress>,
) -> Option<()> {
    let mut offset = part.file.as_file().metadata().ok()?.len();
    let mut request = transport::client().ok()?.get(job.url.clone());
    if offset > 0
        && let Some(tag) = &part.etag
    {
        request = request
            .header(header::RANGE, format!("bytes={offset}-"))
            .header(header::IF_RANGE, tag);
    }
    let mut res = transport::get(request).await.ok()?;
    let tag = res
        .headers()
        .get(header::ETAG)
        .and_then(|v| v.to_str().ok())
        .filter(|s| s.starts_with('"') && s.ends_with('"'))
        .map(str::to_owned);
    let total = match res.status().as_u16() {
        206 if offset > 0 && tag.is_some() && tag == part.etag => Some(range_total(
            res.headers().get(header::CONTENT_RANGE)?.to_str().ok()?,
            offset,
        )?),
        200 => {
            offset = 0;
            part.file.as_file().set_len(0).ok()?;
            part.etag = tag;
            res.content_length()
        }
        416 => {
            part.etag = None;
            return None;
        }
        _ => return None,
    };
    if total.is_some_and(|n| n > LIMIT) {
        return None;
    }
    let mut writer = tokio::fs::OpenOptions::new()
        .append(true)
        .open(part.file.path())
        .await
        .ok()?;
    let mut received = offset;
    let mut meter = Meter::new(speed);
    while let Some(chunk) = res.chunk().await.ok()? {
        received += chunk.len() as u64;
        if received > total.unwrap_or(LIMIT) {
            return None;
        }
        if meter.tick(received - offset).await {
            let _ = progress.send(Progress { received, total });
        }
        writer.write_all(&chunk).await.ok()?;
    }
    if total.is_some_and(|n| n != received) {
        return None;
    }
    writer.sync_all().await.ok()?;
    let _ = progress.send(Progress { received, total });
    Some(())
}

#[tauri::command]
pub async fn run_download(
    id: usize,
    speed: u32,
    progress: Channel<Progress>,
) -> Result<String, CommandError> {
    let job = jobs().get(id).ok_or(FAILED)?;
    let mut slot = job.partial.try_lock().map_err(|_| FAILED)?;
    let mut stop = job.stop.subscribe();
    if slot.is_none() {
        let Some(file) = rfd::AsyncFileDialog::new()
            .set_file_name(file_name(job.url.path()))
            .save_file()
            .await
        else {
            return Ok("cancelled".into());
        };
        let destination = file.path().to_owned();
        if destination.exists() {
            return Err(EXISTS);
        }
        let file = tempfile::NamedTempFile::new_in(destination.parent().ok_or(FAILED)?)
            .map_err(|_| FAILED)?;
        *slot = Some(Partial {
            file,
            destination,
            etag: None,
        });
    }
    let result = tokio::select! {
        biased;
        _ = stop.changed() => None,
        done = async {
            let _permit = SLOTS.acquire().await.ok()?;
            transfer(job,slot.as_mut()?,speed,&progress).await
        } => Some(done),
    };
    match result {
        None if *stop.borrow() => {
            *slot = None;
            Ok("cancelled".into())
        }
        None => Ok("paused".into()),
        Some(None) => Err(FAILED),
        Some(Some(())) => {
            let part = slot.take().ok_or(FAILED)?;
            part.file
                .persist_noclobber(part.destination)
                .map_err(|_| FAILED)?;
            Ok("done".into())
        }
    }
}
