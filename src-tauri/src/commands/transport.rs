// Only Rust selects endpoints. Do not expose an arbitrary URL or headers through IPC.
#[cfg(any(feature = "updater", feature = "http-client"))]
use reqwest::Client;
#[cfg(feature = "http-client")]
use reqwest::{RequestBuilder, Response};
#[cfg(any(feature = "updater", feature = "http-client"))]
use std::time::Duration;
#[cfg(any(feature = "updater", feature = "downloads"))]
use std::time::Instant;

pub fn init_tls() {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
}
#[cfg(any(feature = "updater", feature = "http-client"))]
pub fn client() -> reqwest::Result<Client> {
    init_tls();
    let mut builder = Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .read_timeout(Duration::from_secs(20));
    if let Ok(url) = std::env::var("APP_HTTPS_PROXY")
        && !url.is_empty()
    {
        builder = builder.proxy(reqwest::Proxy::https(url)?);
    }
    builder.build()
}

// Only retry cloneable, idempotent GET requests. A response body is never replayed.
#[cfg(feature = "http-client")]
pub async fn get(request: RequestBuilder) -> reqwest::Result<Response> {
    for delay in [250, 750] {
        let Some(attempt) = request.try_clone() else {
            break;
        };
        let result = attempt.send().await;
        match &result {
            Ok(res) if res.status().is_server_error() => (),
            Err(err) if err.is_connect() || err.is_timeout() => (),
            _ => return result,
        }
        drop(result);
        tokio::time::sleep(Duration::from_millis(delay)).await;
    }
    request.send().await
}

#[cfg(any(feature = "updater", feature = "downloads"))]
pub struct Meter {
    last: Instant,
    start: Instant,
    speed: u64,
}

#[cfg(any(feature = "updater", feature = "downloads"))]
impl Meter {
    pub fn new(kib: u32) -> Self {
        Self {
            last: Instant::now(),
            start: Instant::now(),
            speed: u64::from(kib) * 1024,
        }
    }
    pub async fn tick(&mut self, bytes: u64) -> bool {
        if self.speed != 0 {
            let target = Duration::from_secs_f64(bytes as f64 / self.speed as f64);
            tokio::time::sleep(target.saturating_sub(self.start.elapsed())).await;
        }
        if self.last.elapsed() < Duration::from_millis(150) {
            return false;
        }
        self.last = Instant::now();
        true
    }
}
