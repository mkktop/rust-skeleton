use super::CommandError;
use crate::platform::settings::Preferences;
use serde::{Deserialize, Serialize};
use std::{
    fs::File,
    io::{Read, Write},
    path::Path,
};
use tempfile::NamedTempFile;

const MAX_BYTES: u64 = 64 * 1024;
const INVALID: CommandError = CommandError {
    code: "IMPORT_INVALID",
    message: "请选择本应用导出的有效设置文件，大小不能超过 64 KiB。",
};
const WRITE_FAILED: CommandError = CommandError {
    code: "EXPORT_FAILED",
    message: "无法导出设置，请检查文件名和目录权限。",
};

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Backup {
    app_id: String,
    version: u32,
    preferences: Preferences,
}

fn json_file(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
}

fn load(path: &Path, id: &str) -> Result<Preferences, CommandError> {
    if !json_file(path) || !path.is_file() {
        return Err(INVALID);
    }
    let mut bytes = Vec::new();
    File::open(path)
        .and_then(|f| f.take(MAX_BYTES + 1).read_to_end(&mut bytes))
        .map_err(|_| INVALID)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(INVALID);
    }
    let data: Backup = serde_json::from_slice(&bytes).map_err(|_| INVALID)?;
    if data.version != 1 || data.app_id != id {
        return Err(INVALID);
    }
    Ok(data.preferences)
}

fn write(path: &Path, data: &Backup) -> Result<(), CommandError> {
    if !json_file(path) {
        return Err(WRITE_FAILED);
    }
    let mut file =
        NamedTempFile::new_in(path.parent().ok_or(WRITE_FAILED)?).map_err(|_| WRITE_FAILED)?;
    let bytes = serde_json::to_vec_pretty(data).map_err(|_| WRITE_FAILED)?;
    file.write_all(&bytes)
        .and_then(|_| file.as_file().sync_all())
        .map_err(|_| WRITE_FAILED)?;
    // Never replace an existing file (including live settings.json).
    file.persist_noclobber(path).map_err(|err| {
        if err.error.kind() == std::io::ErrorKind::AlreadyExists {
            CommandError {
                code: "EXPORT_EXISTS",
                message: "文件已存在，请使用新的文件名。",
            }
        } else {
            WRITE_FAILED
        }
    })?;
    Ok(())
}

#[tauri::command]
pub async fn import_settings(app: tauri::AppHandle) -> Result<Option<Preferences>, CommandError> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("JSON", &["json"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    tauri::async_runtime::spawn_blocking(move || {
        load(file.path(), &app.config().identifier).map(Some)
    })
    .await
    .map_err(|_| INVALID)?
}

#[tauri::command]
pub async fn export_settings(
    app: tauri::AppHandle,
    input: Preferences,
) -> Result<bool, CommandError> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("JSON", &["json"])
        .set_file_name("preferences.json")
        .save_file()
        .await
    else {
        return Ok(false);
    };
    tauri::async_runtime::spawn_blocking(move || {
        write(
            file.path(),
            &Backup {
                app_id: app.config().identifier.clone(),
                version: 1,
                preferences: input,
            },
        )
    })
    .await
    .map_err(|_| WRITE_FAILED)??;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scoped_round_trip_rejects_overwrites_and_invalid_input() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("prefs.json");
        let data = Backup {
            app_id: "app.one".into(),
            version: 1,
            preferences: Preferences {
                collapsed: true,
                ..Default::default()
            },
        };
        write(&path, &data).unwrap();
        assert!(write(&path, &data).is_err());
        assert_eq!(load(&path, "app.one").unwrap(), data.preferences);
        assert!(load(&path, "app.two").is_err());
        let mut doc = serde_json::to_value(&data).unwrap();
        doc["version"] = 2.into();
        std::fs::write(&path, doc.to_string()).unwrap();
        assert!(load(&path, "app.one").is_err());
        doc["version"] = 1.into();
        doc["preferences"]["token"] = "unexpected".into();
        std::fs::write(&path, doc.to_string()).unwrap();
        assert!(load(&path, "app.one").is_err());
        std::fs::write(&path, vec![b' '; MAX_BYTES as usize + 1]).unwrap();
        assert!(load(&path, "app.one").is_err());
    }
}
