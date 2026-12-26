use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{self, Write},
    path::Path,
};
use tempfile::{Builder, NamedTempFile};

const VERSION: u32 = 1;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Locale {
    #[default]
    #[serde(rename = "zh-CN")]
    Chinese,
    #[serde(rename = "en")]
    English,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Preferences {
    pub theme: Theme,
    #[serde(default)]
    pub locale: Locale,
    pub collapsed: bool,
    #[serde(default)]
    pub check_on_startup: bool,
    #[serde(default)]
    pub shortcut: bool,
    #[serde(default)]
    pub notify_on_finish: bool,
}

#[derive(Serialize, Deserialize)]
struct Document {
    version: u32,
    preferences: Preferences,
}

#[derive(Debug)]
pub enum ReadResult {
    Ready(Preferences),
    Damaged(Vec<u8>),
    Unsupported,
}

pub fn read(path: &Path) -> io::Result<ReadResult> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(err) if err.kind() == io::ErrorKind::NotFound => {
            return Ok(ReadResult::Ready(Preferences::default()));
        }
        Err(err) => return Err(err),
    };
    // Check the version before decoding preferences that may use a newer schema.
    let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes) else {
        return Ok(ReadResult::Damaged(bytes));
    };
    if value.get("version").is_some_and(|v| v != VERSION) {
        return Ok(ReadResult::Unsupported);
    }
    Ok(match serde_json::from_value::<Document>(value) {
        Ok(doc) => ReadResult::Ready(doc.preferences),
        Err(_) => ReadResult::Damaged(bytes),
    })
}

pub fn save(path: &Path, preferences: Preferences) -> io::Result<()> {
    let dir = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(dir)?;
    match read(path)? {
        ReadResult::Unsupported => return Err(io::ErrorKind::Unsupported.into()),
        ReadResult::Damaged(original) => {
            let mut backup = Builder::new()
                .prefix("settings-")
                .suffix(".bak")
                .tempfile_in(dir)?;
            backup.write_all(&original)?;
            backup.as_file().sync_all()?;
            backup.keep()?;
            tracing::warn!("preserved invalid settings in a backup file");
        }
        ReadResult::Ready(_) => {}
    }

    let mut tmp = NamedTempFile::new_in(dir)?;
    serde_json::to_writer_pretty(
        &mut tmp,
        &Document {
            version: VERSION,
            preferences,
        },
    )?;
    tmp.as_file().sync_all()?;
    tmp.persist(path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_settings_default_to_chinese_and_unknown_languages_are_rejected() {
        let old = r#"{"theme":"light","collapsed":true}"#;
        assert_eq!(
            serde_json::from_str::<Preferences>(old).unwrap().locale,
            Locale::Chinese
        );
        assert!(
            serde_json::from_str::<Preferences>(
                r#"{"theme":"light","collapsed":true,"locale":"xx"}"#
            )
            .is_err()
        );
    }

    #[test]
    fn first_run_and_replacement() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("new/settings.json");
        let ReadResult::Ready(defaults) = read(&path).unwrap() else {
            panic!()
        };
        assert_eq!(defaults, Preferences::default());
        assert!(!path.exists());
        save(&path, defaults).unwrap();
        let updated = Preferences {
            theme: Theme::Dark,
            collapsed: true,
            check_on_startup: true,
            ..Preferences::default()
        };
        save(&path, updated).unwrap();
        assert!(matches!(read(&path).unwrap(), ReadResult::Ready(p) if p == updated));
    }

    #[test]
    fn preserves_damaged_bytes_before_overwriting() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        let damaged = b"{\xff";
        fs::write(&path, damaged).unwrap();
        assert!(matches!(read(&path).unwrap(), ReadResult::Damaged(_)));
        assert_eq!(fs::read(&path).unwrap(), damaged);
        save(&path, Preferences::default()).unwrap();
        let backup = fs::read_dir(dir.path())
            .unwrap()
            .map(|e| e.unwrap().path())
            .find(|p| p.extension().is_some_and(|ext| ext == "bak"))
            .unwrap();
        assert_eq!(fs::read(backup).unwrap(), damaged);
        assert!(matches!(read(&path).unwrap(), ReadResult::Ready(_)));
    }

    #[test]
    fn never_downgrades_unknown_versions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        let newer = r#"{"version":2,"future":true}"#;
        fs::write(&path, newer).unwrap();
        assert!(matches!(read(&path).unwrap(), ReadResult::Unsupported));
        assert!(save(&path, Preferences::default()).is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), newer);
    }

    #[test]
    fn reports_unreadable_paths_without_replacing_them() {
        let dir = tempfile::tempdir().unwrap();
        assert!(read(dir.path()).is_err());
        assert!(save(dir.path(), Preferences::default()).is_err());
        assert!(dir.path().is_dir());
    }
}
