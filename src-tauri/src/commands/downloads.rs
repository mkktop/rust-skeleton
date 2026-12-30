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
const CONFLICT: CommandError = CommandError {
    code: "DOWNLOAD_CONFLICT",
    message: "已下载完成，但目标位置出现了同名文件。请移走该文件后重试。",
};
const LIMIT: u64 = 8 * 1024 * 1024 * 1024;
static SLOTS: Semaphore = Semaphore::const_new(3);

struct Partial {
    file: tempfile::NamedTempFile,
    destination: PathBuf,
    etag: Option<String>,
    complete: bool,
}

// Keep a finished file when it cannot be moved into place, so a retry does not download it again.
fn finish(slot: &mut Option<Partial>) -> Result<(), CommandError> {
    let part = slot.take().ok_or(FAILED)?;
    let Err(err) = part.file.persist_noclobber(&part.destination) else {
        return Ok(());
    };
    let conflict = err.error.kind() == std::io::ErrorKind::AlreadyExists;
    *slot = Some(Partial {
        file: err.file,
        complete: true,
        ..part
    });
    Err(if conflict { CONFLICT } else { FAILED })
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
            complete: false,
        });
    }
    if slot.as_ref().is_some_and(|part| part.complete) {
        return finish(&mut slot).map(|_| "done".into());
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
            finish(&mut slot)?;
            Ok("done".into())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, io::Write};

    #[test]
    fn a_finished_download_survives_a_name_conflict() {
        let dir = tempfile::tempdir().unwrap();
        let destination = dir.path().join("tool.zip");
        let mut file = tempfile::NamedTempFile::new_in(dir.path()).unwrap();
        file.write_all(b"downloaded").unwrap();
        let mut slot = Some(Partial {
            file,
            destination: destination.clone(),
            etag: None,
            complete: false,
        });
        fs::write(&destination, "existing").unwrap();
        assert_eq!(finish(&mut slot).unwrap_err().code, "DOWNLOAD_CONFLICT");
        assert_eq!(fs::read(&destination).unwrap(), b"existing");
        assert!(slot.as_ref().unwrap().complete);
        fs::remove_file(&destination).unwrap();
        finish(&mut slot).unwrap();
        assert_eq!(fs::read(&destination).unwrap(), b"downloaded");
        assert!(slot.is_none());
    }
}
