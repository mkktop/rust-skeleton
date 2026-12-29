use reqwest::{Client, Response, header};
use semver::Version;
use serde_json::Value;
use std::time::Duration;
use tauri::Url;

const GITHUB_SUFFIX: &str = "/releases/latest/download/latest.json";
#[cfg(not(target_os = "macos"))]
const PLATFORM: &str = "windows-x86_64";
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
const PLATFORM: &str = "darwin-aarch64";
#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
const PLATFORM: &str = "darwin-x86_64";

// Total deadline for manifests and release lists.
const METADATA: Option<Duration> = Some(Duration::from_secs(15));

fn installer_name() -> String {
    if cfg!(target_os = "macos") {
        format!("{PLATFORM}.app.tar.gz")
    } else {
        format!("{PLATFORM}-setup.exe")
    }
}

#[derive(Debug, PartialEq)]
pub enum Failure {
    Offline,
    Invalid,
}

use Failure::{Invalid, Offline};

#[derive(Clone, Debug)]
pub struct Source {
    endpoint: Url,
    repo: Option<String>,
}

fn https(url: &Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
}

fn version(value: &str, beta: bool) -> Option<Version> {
    let v = Version::parse(value).ok()?;
    if !v.build.is_empty()
        || v <= Version::new(0, 0, 0)
        || [v.major, v.minor, v.patch].iter().any(|n| *n > 65535)
    {
        return None;
    }
    if beta {
        let number = v.pre.as_str().strip_prefix("beta.")?;
        if !number.bytes().all(|c| c.is_ascii_digit()) || number.parse::<u16>().ok()? == 0 {
            return None;
        }
    } else if !v.pre.is_empty() {
        return None;
    }
    Some(v)
}

fn newest_beta(list: &Value) -> Result<String, Failure> {
    list.as_array()
        .ok_or(Invalid)?
        .iter()
        .filter(|r| r["prerelease"] == true && r["draft"] == false)
        .filter_map(|r| version(r["tag_name"].as_str()?.strip_prefix('v')?, true))
        .max()
        .map(|v| v.to_string())
        .ok_or(Offline)
}

fn cdn(url: &Url) -> bool {
    https(url)
        && url.port().is_none()
        && matches!(
            url.host_str(),
            Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com")
        )
}

// A total deadline suits small metadata. Installers may be large and links slow, so they
// rely on the shared client's read timeout, which only ends a transfer that has stalled.
async fn get(client: &Client, url: Url, deadline: Option<Duration>) -> Result<Response, Failure> {
    let mut request = client
        .get(url)
        .header(header::USER_AGENT, "Tauri-Desktop-Updater");
    if let Some(limit) = deadline {
        request = request.timeout(limit);
    }
    let response = request.send().await.map_err(|_| Offline)?;
    if response.status().is_redirection() || response.status() == 200 {
        Ok(response)
    } else {
        Err(Offline)
    }
}

fn location(response: &Response) -> Result<Url, Failure> {
    let header = response
        .headers()
        .get(header::LOCATION)
        .ok_or(Invalid)?
        .to_str()
        .map_err(|_| Invalid)?;
    Url::parse(header).map_err(|_| Invalid)
}

async fn json(mut response: Response, limit: usize) -> Result<Value, Failure> {
    if response.status() != 200 {
        return Err(Invalid);
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| Offline)? {
        if body.len() + chunk.len() > limit {
            return Err(Invalid);
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| Invalid)
}

impl Source {
    pub fn parse(input: &str) -> Option<Self> {
        let endpoint = Url::parse(input).ok()?;
        if !https(&endpoint)
            || endpoint.query().is_some()
            || !endpoint.path().ends_with("/latest.json")
        {
            return None;
        }
        let repo = if endpoint.host_str() == Some("github.com") {
            let name = endpoint
                .path()
                .strip_prefix('/')?
                .strip_suffix(GITHUB_SUFFIX)?;
            if endpoint.port().is_some()
                || name.split('/').count() != 2
                || name.split('/').any(|part| {
                    part.is_empty()
                        || !part
                            .bytes()
                            .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
                })
            {
                return None;
            }
            Some(name.to_owned())
        } else {
            None
        };
        Some(Self { endpoint, repo })
    }

    pub fn label(&self) -> String {
        self.repo
            .as_ref()
            .map(|repo| format!("GitHub · {repo}"))
            .unwrap_or_else(|| self.endpoint.host_str().unwrap_or_default().into())
    }

    fn asset(&self, value: &str, name: &str) -> Result<Url, Failure> {
        if let Some(repo) = &self.repo {
            return self
                .endpoint
                .join(&format!("/{repo}/releases/download/v{value}/{name}"))
                .map_err(|_| Invalid);
        }
        let prefix = if value.contains("-beta.") {
            "beta/"
        } else {
            ""
        };
        self.endpoint
            .join(&format!("{prefix}releases/{value}/{name}"))
            .map_err(|_| Invalid)
    }

    pub fn installer(&self, value: &str) -> Result<Url, Failure> {
        self.asset(value, &installer_name())
    }

    // The shared client never follows redirects. Only a pinned GitHub asset may hop to its CDN.
    async fn fetch(
        &self,
        client: &Client,
        url: Url,
        deadline: Option<Duration>,
    ) -> Result<Response, Failure> {
        let response = get(client, url, deadline).await?;
        if response.status() == 200 {
            return Ok(response);
        }
        let next = location(&response)?;
        if self.repo.is_none() || !cdn(&next) {
            return Err(Invalid);
        }
        let response = get(client, next, deadline).await?;
        if response.status() != 200 {
            return Err(Invalid);
        }
        Ok(response)
    }

    pub async fn download(&self, client: &Client, value: &str) -> Result<Response, Failure> {
        self.fetch(client, self.installer(value)?, None).await
    }

    fn stable_tag(&self, next: &Url) -> Result<String, Failure> {
        let tag = next
            .path()
            .rsplit('/')
            .nth(1)
            .and_then(|t| t.strip_prefix('v'))
            .ok_or(Invalid)?;
        version(tag, false).ok_or(Invalid)?;
        if self.asset(tag, "latest.json")? != *next {
            return Err(Invalid);
        }
        Ok(tag.to_owned())
    }

    pub async fn manifest(
        &self,
        client: &Client,
        beta: bool,
        app_id: &str,
    ) -> Result<Value, Failure> {
        let (url, tag) = if let Some(repo) = &self.repo {
            let tag = if beta {
                let api = Url::parse(&format!(
                    "https://api.github.com/repos/{repo}/releases?per_page=100"
                ))
                .map_err(|_| Invalid)?;
                newest_beta(&json(get(client, api, METADATA).await?, 4 * 1024 * 1024).await?)?
            } else {
                let response = get(client, self.endpoint.clone(), METADATA).await?;
                self.stable_tag(&location(&response)?)?
            };
            (self.asset(&tag, "latest.json")?, Some(tag))
        } else {
            let path = if beta {
                "beta/latest.json"
            } else {
                "latest.json"
            };
            (self.endpoint.join(path).map_err(|_| Invalid)?, None)
        };
        let data = json(self.fetch(client, url, METADATA).await?, 256 * 1024).await?;
        self.validate(&data, beta, app_id, tag.as_deref())?;
        Ok(data)
    }

    fn validate(
        &self,
        data: &Value,
        beta: bool,
        app_id: &str,
        tag: Option<&str>,
    ) -> Result<(), Failure> {
        let v = data["version"].as_str().ok_or(Invalid)?;
        version(v, beta).ok_or(Invalid)?;
        if data["appId"] != app_id
            || tag.is_some_and(|t| t != v)
            || data["platforms"][PLATFORM]["url"] != self.installer(v)?.as_str()
        {
            return Err(Invalid);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn github() -> Source {
        Source::parse("https://github.com/org/app/releases/latest/download/latest.json").unwrap()
    }

    #[test]
    fn github_redirects_cannot_change_repo_or_track() {
        let gh = github();
        let tag = gh.asset("1.2.3", "latest.json").unwrap();
        assert_eq!(gh.stable_tag(&tag).unwrap(), "1.2.3");
        for path in [
            "https://other.org/org/app/releases/download/v1.2.3/latest.json",
            "https://github.com/org/other/releases/download/v1.2.3/latest.json",
            "https://github.com/org/app/releases/download/v1.2.3-beta.2/latest.json",
            "https://github.com/org/app/releases/download/v1.2.3/latest.json?other",
        ] {
            assert!(gh.stable_tag(&Url::parse(path).unwrap()).is_err());
        }
        assert!(cdn(&Url::parse(
            "https://release-assets.githubusercontent.com/a?token=x"
        )
        .unwrap()));
        for url in [
            "https://objects.githubusercontent.com.invalid/x",
            "http://objects.githubusercontent.com/x",
            "https://user@objects.githubusercontent.com/x",
            "https://objects.githubusercontent.com:8443/x",
        ] {
            assert!(!cdn(&Url::parse(url).unwrap()));
        }
    }

    #[test]
    fn beta_is_opt_in_and_numerically_ordered() {
        let list = json!([
            {"prerelease":true,"draft":false,"tag_name":"v1.0.0-beta.9"},
            {"prerelease":true,"draft":false,"tag_name":"v1.0.0-beta.11"},
            {"prerelease":true,"draft":true,"tag_name":"v1.0.0-beta.12"},
            {"prerelease":false,"draft":false,"tag_name":"v2.0.0"}
        ]);
        assert_eq!(newest_beta(&list).unwrap(), "1.0.0-beta.11");
        for v in [
            "1.0.0",
            "1.0.0-beta.0",
            "1.0.0-beta.65536",
            "1.0.0-rc.1",
            "1.0.0-beta.1+build",
        ] {
            assert!(version(v, true).is_none());
        }
        let source = Source::parse("https://example.org/app/latest.json").unwrap();
        assert_eq!(
            source.installer("1.0.0-beta.1").unwrap().as_str(),
            format!(
                "https://example.org/app/beta/releases/1.0.0-beta.1/{}",
                installer_name()
            )
        );
    }

    #[test]
    fn restricts_artifacts_to_project_version_and_app() {
        let source = Source::parse("https://updates.example.org/project/latest.json").unwrap();
        let data = json!({"appId":"org.app","version":"1.2.3","platforms":{(PLATFORM):{
            "url":format!("https://updates.example.org/project/releases/1.2.3/{}", installer_name())}}});
        assert!(source.validate(&data, false, "org.app", None).is_ok());
        assert!(source.validate(&data, true, "org.app", None).is_err());
        assert!(source.validate(&data, false, "other", None).is_err());
        assert!(
            source
                .validate(&data, false, "org.app", Some("1.2.4"))
                .is_err()
        );
        assert!(github().validate(&data, false, "org.app", None).is_err());
        for bad in [
            "https://other.org/project/latest.json",
            "https://updates.example.org/other/latest.json",
        ] {
            assert!(
                Source::parse(bad)
                    .unwrap()
                    .validate(&data, false, "org.app", None)
                    .is_err()
            );
        }
        assert!(Source::parse("http://updates.example.org/latest.json").is_none());
    }

    #[test]
    fn slow_installers_outlive_the_metadata_deadline() {
        use std::io::{Read, Write};
        // This test may run before anything else has selected a TLS provider.
        crate::commands::transport::init_tls();
        let client = Client::builder().no_proxy().build().unwrap();
        tauri::async_runtime::block_on(async {
            for (deadline, complete) in [(Some(Duration::from_millis(300)), false), (None, true)] {
                let socket = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
                let url = format!("http://{}", socket.local_addr().unwrap());
                let server = std::thread::spawn(move || {
                    let (mut stream, _) = socket.accept().unwrap();
                    assert!(stream.read(&mut [0; 2048]).unwrap() > 0);
                    let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 6\r\n\r\n");
                    for _ in 0..6 {
                        std::thread::sleep(Duration::from_millis(150));
                        let _ = stream.write_all(b"x");
                    }
                });
                let mut response = get(&client, Url::parse(&url).unwrap(), deadline)
                    .await
                    .unwrap();
                let mut received = 0;
                let done = loop {
                    match response.chunk().await {
                        Ok(Some(chunk)) => received += chunk.len(),
                        Ok(None) => break true,
                        Err(_) => break false,
                    }
                };
                assert_eq!(done && received == 6, complete);
                server.join().unwrap();
            }
        });
    }
}
