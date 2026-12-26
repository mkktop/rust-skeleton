use super::CommandError;
use reqwest::{Client, Url, redirect::Policy};
use serde::de::DeserializeOwned;
use std::{sync::OnceLock, time::Duration};

const REQUEST_FAILED: CommandError = CommandError {
    code: "HTTP_REQUEST",
    message: "无法连接服务，请检查网络或稍后重试。",
};
const INVALID_RESPONSE: CommandError = CommandError {
    code: "HTTP_RESPONSE",
    message: "服务未返回有效的 JSON，或数据超过 1 MiB。",
};
const LIMIT: usize = 1024 * 1024;
static CLIENT: OnceLock<Result<Client, CommandError>> = OnceLock::new();

fn client() -> Result<&'static Client, CommandError> {
    CLIENT
        .get_or_init(|| {
            // The updater uses reqwest's rustls-no-provider feature and may be disabled.
            if rustls::crypto::CryptoProvider::get_default().is_none() {
                #[allow(
                    deprecated,
                    reason = "use the same TLS provider as tauri-plugin-updater 2"
                )]
                let _ = rustls::crypto::ring::default_provider().install_default();
            }
            Client::builder()
                .https_only(true)
                .redirect(Policy::none())
                .connect_timeout(Duration::from_secs(5))
                .timeout(Duration::from_secs(15))
                .build()
                .map_err(|_| REQUEST_FAILED)
        })
        .as_ref()
        .map_err(|_| REQUEST_FAILED)
}

fn endpoint(value: &str) -> Option<Url> {
    Url::parse(value).ok().filter(|u| {
        u.scheme() == "https"
            && u.has_host()
            && u.username().is_empty()
            && u.password().is_none()
            && u.fragment().is_none()
            && u.query().is_none()
    })
}

pub fn configured_url() -> Option<Url> {
    endpoint(option_env!("APP_HEALTH_URL").unwrap_or_default())
}

// The calling Rust command selects the endpoint and response type. Neither URLs
// nor arbitrary headers can be supplied by JavaScript.
pub async fn get_json<T: DeserializeOwned>(
    url: Url,
    bearer: Option<&str>,
) -> Result<T, CommandError> {
    let mut request = client()?
        .get(url)
        .header(reqwest::header::ACCEPT, "application/json");
    if let Some(token) = bearer {
        request = request.bearer_auth(token);
    }
    execute(request).await
}

async fn execute<T: DeserializeOwned>(request: reqwest::RequestBuilder) -> Result<T, CommandError> {
    let mut response = request.send().await.map_err(|e| {
        if e.is_timeout() {
            CommandError {
                code: "HTTP_TIMEOUT",
                message: "连接服务超时。",
            }
        } else {
            REQUEST_FAILED
        }
    })?;
    if !response.status().is_success() {
        return Err(CommandError {
            code: "HTTP_STATUS",
            message: "服务返回非成功状态，请检查地址和访问权限。",
        });
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| REQUEST_FAILED)? {
        if chunk.len() > LIMIT - bytes.len() {
            return Err(INVALID_RESPONSE);
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| INVALID_RESPONSE)
}

#[tauri::command]
pub async fn check_service(
    _app: tauri::AppHandle,
    authenticated: bool,
) -> Result<(), CommandError> {
    let url = configured_url().ok_or(CommandError {
        code: "HTTP_CONFIG",
        message: "未配置有效的服务地址。",
    })?;
    let unavailable = CommandError {
        code: "CREDENTIAL_MISSING",
        message: "请先保存访问令牌。",
    };
    if authenticated {
        #[cfg(all(any(windows, target_os = "macos"), feature = "credentials"))]
        {
            let token = super::credentials::token(&_app)?.ok_or(unavailable)?;
            return get_json::<serde_json::Value>(url, Some(&token))
                .await
                .map(|_| ());
        }
        #[cfg(not(all(any(windows, target_os = "macos"), feature = "credentials")))]
        return Err(unavailable);
    }
    get_json::<serde_json::Value>(url, None).await.map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{Read, Write},
        net::TcpListener,
    };

    #[test]
    fn accepts_only_clean_https_endpoints() {
        for url in [
            "",
            "http://example.org",
            "https://u:p@example.org",
            "https://example.org/?key=x",
            "https://example.org/#a",
        ] {
            assert!(endpoint(url).is_none());
        }
        assert!(endpoint("https://api.example.org/status").is_some());
        assert!(client().is_ok());
    }

    #[test]
    fn bounded_json_and_status_errors_on_loopback() {
        tauri::async_runtime::block_on(async {
            client().unwrap();
            let local = Client::builder()
                .no_proxy()
                .redirect(Policy::none())
                .timeout(Duration::from_secs(4))
                .build()
                .unwrap();
            for (status, body, error) in [
                (200, r#"{"ok":true}"#.to_owned(), None),
                (302, "{}".into(), Some("HTTP_STATUS")),
                (403, "denied".into(), Some("HTTP_STATUS")),
                (200, "bad".into(), Some("HTTP_RESPONSE")),
                (200, " ".repeat(LIMIT + 1) + "{}", Some("HTTP_RESPONSE")),
            ] {
                let socket = TcpListener::bind("127.0.0.1:0").unwrap();
                let url = format!("http://{}", socket.local_addr().unwrap());
                let worker = std::thread::spawn(move || {
                    let (mut stream, _) = socket.accept().unwrap();
                    let mut scratch = [0; 2048];
                    assert!(stream.read(&mut scratch).unwrap() > 0);
                    let _ = write!(
                        stream,
                        "HTTP/1.1 {status} Test\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    );
                });
                let result = execute::<serde_json::Value>(local.get(url)).await;
                worker.join().unwrap();
                assert_eq!(result.err().map(|e| e.code), error);
            }
        });
    }
}
