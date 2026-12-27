#![cfg(feature = "updater")]
//! Runs on staged artifacts via npm run release:prepare / release:publish.
use std::{env, fs, path::PathBuf};
use tauri::test::{mock_builder, mock_context, noop_assets};
use tauri_plugin_updater::UpdaterExt;

#[test]
#[ignore = "requires a signed desktop release"]
fn verify_staged_release() {
    let dir = PathBuf::from(env::var_os("STAGED_RELEASE").unwrap());
    let platform = env::var("STAGED_PLATFORM").unwrap();
    let read = |name: &str| fs::read(dir.join(name)).unwrap();
    let overlay: serde_json::Value = serde_json::from_slice(&read("updater.json")).unwrap();
    let manifest: serde_json::Value = serde_json::from_slice(&read("latest.json")).unwrap();
    let mut context = mock_context(noop_assets());
    context
        .config_mut()
        .plugins
        .0
        .insert("updater".into(), overlay["plugins"]["updater"].clone());
    context.package_info_mut().version = "0.0.0".parse().unwrap();
    let app = mock_builder()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .build(context)
        .unwrap();
    let updater = app
        .updater_builder()
        .target(platform.as_str())
        .build()
        .unwrap();
    let release = updater
        .restore_update(manifest.clone())
        .unwrap()
        .expect("expected a newer release");
    let mut bytes = read(&env::var("STAGED_FILE").unwrap());
    release.verify(&bytes).expect("invalid installer signature");
    let mut altered = manifest.clone();
    altered["version"] = format!("{}-test", release.version).into();
    let other = updater.restore_update(altered).unwrap().unwrap();
    assert!(other.verify(&bytes).is_err());
    bytes[0] ^= 1;
    assert!(release.verify(&bytes).is_err());
    bytes[0] ^= 1;
    #[cfg(debug_assertions)]
    verify_local_download(&app, manifest, bytes, &platform);
}

// Exercise the actual HTTP client with a short-lived, loopback-only fixture.
// Neither this URL nor the test runtime is included in the packaged desktop app.
#[cfg(debug_assertions)]
fn verify_local_download(
    app: &tauri::App<tauri::test::MockRuntime>,
    mut manifest: serde_json::Value,
    bytes: Vec<u8>,
    platform: &str,
) {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::time::Duration;
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    manifest["platforms"][platform]["url"] = format!("{base}/installer").into();
    let size = bytes.len();
    let server = std::thread::spawn(move || {
        for body in [serde_json::to_vec(&manifest).unwrap(), bytes] {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut request = [0; 4096];
            assert!(stream.read(&mut request).unwrap() > 0);
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            )
            .unwrap();
            stream.write_all(&body).unwrap();
        }
    });
    tauri::async_runtime::block_on(async {
        let sandbox = tempfile::tempdir().unwrap();
        let bundle = sandbox.path().join("Fixture.app");
        let binary = bundle.join("Contents/MacOS/fixture");
        fs::create_dir_all(binary.parent().unwrap()).unwrap();
        fs::write(&binary, "old").unwrap();
        let updater = app
            .updater_builder()
            .executable_path(&binary)
            .target(platform)
            .no_proxy()
            .timeout(Duration::from_secs(10))
            .endpoints(vec![format!("{base}/latest.json").parse().unwrap()])
            .unwrap()
            .build()
            .unwrap();
        let release = updater.check().await.unwrap().unwrap();
        let mut received = 0;
        let verified = release
            .download(|len, _| received += len, || {})
            .await
            .unwrap();
        assert_eq!(received, size);
        assert_eq!(verified.len(), size);
        #[cfg(target_os = "macos")]
        if platform.starts_with("darwin-") {
            release.install(verified).expect("replace temporary app");
            assert!(!binary.exists());
            assert!(bundle.join("Contents/Info.plist").is_file());
            assert!(
                std::process::Command::new("codesign")
                    .args(["--verify", "--deep", "--strict"])
                    .arg(&bundle)
                    .status()
                    .unwrap()
                    .success()
            );
        }
    });
    server.join().unwrap();
}
