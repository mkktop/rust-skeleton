use base64::prelude::{BASE64_STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use std::{
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
};
use tauri::State;

#[derive(Default)]
struct Paths {
    folder: Option<PathBuf>,
    icon: Option<PathBuf>,
}

#[derive(Default)]
pub struct Creator {
    paths: Mutex<Paths>,
    running: std::sync::Arc<Mutex<()>>,
}

#[derive(Serialize)]
pub struct Selection {
    path: String,
    preview: Option<String>,
}

// Read only a user-selected icon. The WebView renders the data URL in an img element.
fn icon_preview(path: &Path) -> Result<String, &'static str> {
    let ext = path.extension().and_then(|v| v.to_str()).ok_or("ICON")?;
    let mime = match ext.to_ascii_lowercase().as_str() {
        "svg" => "image/svg+xml",
        "png" => "image/png",
        _ => return Err("ICON"),
    };
    const LIMIT: u64 = 4 * 1024 * 1024;
    let mut data = Vec::new();
    std::fs::File::open(path)
        .map_err(|_| "ICON")?
        .take(LIMIT + 1)
        .read_to_end(&mut data)
        .map_err(|_| "ICON")?;
    if data.is_empty() || data.len() as u64 > LIMIT {
        return Err("ICON");
    }
    Ok(format!(
        "data:{mime};base64,{}",
        BASE64_STANDARD.encode(data)
    ))
}

#[tauri::command]
pub async fn creator_pick(
    state: State<'_, Creator>,
    icon: bool,
) -> Result<Option<Selection>, &'static str> {
    let dialog = rfd::AsyncFileDialog::new();
    let choice = if icon {
        dialog
            .add_filter("PNG / SVG", &["png", "svg"])
            .pick_file()
            .await
    } else {
        dialog.pick_folder().await
    };
    let Some(file) = choice else { return Ok(None) };
    let path = file.path().to_owned();
    let label = path.to_str().ok_or("INVALID")?.to_owned();
    let preview = if icon {
        Some(icon_preview(&path)?)
    } else {
        None
    };
    let mut paths = state.paths.lock().map_err(|_| "BUSY")?;
    if icon {
        paths.icon = Some(path)
    } else {
        paths.folder = Some(path)
    }
    Ok(Some(Selection {
        path: label,
        preview,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Project {
    name: String,
    #[serde(default)]
    platform: Option<String>,
    mode: Option<String>,
    product: String,
    id: String,
    version: String,
    modules: Vec<String>,
    accent: String,
    splash: bool,
    tagline: String,
    example: bool,
    git: bool,
    icon: bool,
    url: String,
    #[serde(default)]
    github: String,
    #[serde(default)]
    custom_url: String,
    #[serde(default)]
    primary: String,
    keygen: bool,
    password: String,
    #[serde(default)]
    display: Option<serde_json::Value>,
}

fn destination(folder: &Path, name: &str) -> Result<PathBuf, &'static str> {
    if name.is_empty()
        || name.len() > 60
        || !name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Err("INVALID");
    }
    let dir = folder.join(name);
    if dir.exists() {
        return Err("EXISTS");
    }
    Ok(dir)
}

fn generate(
    input: Project,
    folder: PathBuf,
    icon: Option<PathBuf>,
) -> Result<String, &'static str> {
    let dir = destination(&folder, &input.name)?;
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .ok_or("SOURCE")?;
    if !root.join("scripts/create.mjs").is_file()
        || !root.join("node_modules/@tauri-apps/cli/tauri.js").is_file()
    {
        return Err("SOURCE");
    }
    let options = serde_json::json!({
        "dir": dir, "icon": icon, "platform": input.platform, "mode": input.mode, "name": input.name, "product": input.product,
        "id": input.id, "version": input.version, "accent": input.accent,
        "no-splash": !input.splash, "tagline": input.tagline,
        "modules": if input.modules.is_empty() { "none".into() } else { input.modules.join(",") },
        "git": input.git, "example": input.example, "r2-url": input.url,
        "github-repo": input.github, "static-url": input.custom_url, "primary": input.primary,
        "keygen": input.keygen, "password": input.password, "display": input.display
    });
    // Neither paths nor secrets become shell arguments. Only the bundled template script can run.
    let mut command = Command::new("node");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command
        .current_dir(root)
        .args(["scripts/create.mjs", "--desktop"])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| "SOURCE")?;
    let sent = child
        .stdin
        .take()
        .ok_or("CREATE_FAILED")?
        .write_all(options.to_string().as_bytes());
    let result = child.wait_with_output().map_err(|_| "CREATE_FAILED")?;
    if !result.status.success() || sent.is_err() {
        return Err(
            match String::from_utf8_lossy(&result.stderr).lines().last() {
                Some("KEY_EXISTS") => "KEY_EXISTS",
                Some("EXISTS") => "EXISTS",
                Some("INVALID") => "INVALID",
                _ => "CREATE_FAILED",
            },
        );
    }
    Ok(dir.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn creator_generate(
    state: State<'_, Creator>,
    input: Project,
) -> Result<String, &'static str> {
    let (folder, icon) = {
        let paths = state.paths.lock().map_err(|_| "BUSY")?;
        let folder = paths.folder.clone().ok_or("FOLDER")?;
        let icon = if input.icon {
            Some(paths.icon.clone().ok_or("INVALID")?)
        } else {
            None
        };
        (folder, icon)
    };
    let state = state.inner().running.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = state.try_lock().map_err(|_| "BUSY")?;
        generate(input, folder, icon)
    })
    .await
    .map_err(|_| "CREATE_FAILED")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires npm ci in the template"]
    fn desktop_creates_a_standalone_project() {
        let folder = tempfile::tempdir().unwrap();
        let input = serde_json::from_value(serde_json::json!({
            "platform": "both", "name": "starter-qa", "product": "桌面工具", "id": "dev.qa.starter",
            "version": "0.1.0", "modules": ["tray", "window-state"], "accent": "berry",
            "splash": true, "tagline": "独立工具",
            "example": false, "git": false, "icon": false, "url": "",
            "keygen": false, "password": ""
        }))
        .unwrap();
        let output = generate(input, folder.path().to_owned(), None).unwrap();
        let root = Path::new(&output);
        assert_eq!(root, folder.path().join("starter-qa"));
        assert!(root.join("src-tauri/icons/icon.ico").is_file());
        assert!(root.join("src-tauri/icons/icon.icns").is_file());
        assert!(root.join(".github/workflows/macos.yml").is_file());
        assert!(!root.join("src-tauri/src/creator.rs").exists());
        assert!(!root.join("frontend/src/features/creator").exists());
        let config = std::fs::read_to_string(root.join("src-tauri/tauri.conf.json")).unwrap();
        assert!(config.contains("桌面工具"));
        let brand = std::fs::read_to_string(root.join("frontend/brand.json")).unwrap();
        assert!(brand.contains("独立工具"));
        assert!(
            icon_preview(&root.join("frontend/src/assets/mark.svg"))
                .unwrap()
                .starts_with("data:image/svg+xml;base64,")
        );
        assert!(
            icon_preview(&root.join("src-tauri/icons/32x32.png"))
                .unwrap()
                .starts_with("data:image/png;base64,")
        );
        assert!(icon_preview(&root.join("frontend/brand.json")).is_err());
    }

    #[test]
    fn new_projects_cannot_escape_or_overwrite_the_selected_folder() {
        let folder = tempfile::tempdir().unwrap();
        for name in ["", ".", "../other", "a/b", "a\\b", "D:\\data", "a&calc"] {
            assert_eq!(destination(folder.path(), name), Err("INVALID"));
        }
        let project = destination(folder.path(), "my-app").unwrap();
        assert_eq!(project, folder.path().join("my-app"));
        std::fs::create_dir(project).unwrap();
        assert_eq!(destination(folder.path(), "my-app"), Err("EXISTS"));
    }
}

#[tauri::command]
pub async fn creator_environment() -> Result<[bool; 4], &'static str> {
    tauri::async_runtime::spawn_blocking(|| {
        let available = |name: &str| {
            let mut cmd = Command::new(name);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x08000000);
            }
            cmd.arg("--version")
                .output()
                .is_ok_and(|s| s.status.success())
        };
        [
            available("node"),
            available("cargo"),
            available("git"),
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../node_modules/@tauri-apps/cli/tauri.js")
                .is_file(),
        ]
    })
    .await
    .map_err(|_| "SOURCE")
}
