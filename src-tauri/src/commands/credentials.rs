use super::CommandError;
use keyring::{Entry, Error};
use zeroize::Zeroizing;

const UNAVAILABLE: CommandError = CommandError {
    code: "CREDENTIAL_STORE",
    message: "无法访问 Windows 凭据管理器。",
};

fn entry(app: &tauri::AppHandle) -> Result<Entry, CommandError> {
    Entry::new(&app.config().identifier, "api-token").map_err(|_| UNAVAILABLE)
}

fn read(entry: &Entry) -> Result<Option<Zeroizing<String>>, CommandError> {
    match entry.get_password() {
        Ok(value) => Ok(Some(Zeroizing::new(value))),
        Err(Error::NoEntry) => Ok(None),
        Err(_) => Err(UNAVAILABLE),
    }
}

fn save(entry: &Entry, token: Zeroizing<String>) -> Result<(), CommandError> {
    if token.is_empty() || token.len() > 1024 || !token.bytes().all(|c| c.is_ascii_graphic()) {
        return Err(CommandError {
            code: "CREDENTIAL_INVALID",
            message: "令牌须为 1 至 1024 个可见 ASCII 字符，不能包含空格。",
        });
    }
    entry.set_password(&token).map_err(|_| UNAVAILABLE)
}

fn remove(entry: &Entry) -> Result<(), CommandError> {
    match entry.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(_) => Err(UNAVAILABLE),
    }
}

// This never returns stored credentials to the WebView.
pub fn token(app: &tauri::AppHandle) -> Result<Option<Zeroizing<String>>, CommandError> {
    read(&entry(app)?)
}

#[tauri::command]
pub async fn credential_status(app: tauri::AppHandle) -> Result<bool, CommandError> {
    Ok(token(&app)?.is_some())
}

#[tauri::command]
pub async fn store_credential(app: tauri::AppHandle, input: String) -> Result<(), CommandError> {
    let secret = Zeroizing::new(input);
    save(&entry(&app)?, secret)
}

#[tauri::command]
pub async fn delete_credential(app: tauri::AppHandle) -> Result<(), CommandError> {
    remove(&entry(&app)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn secret_lifecycle_does_not_expose_errors_or_accept_control_characters() {
        let item = Entry::new_with_credential(Box::<keyring::mock::MockCredential>::default());
        assert!(read(&item).unwrap().is_none());
        save(&item, Zeroizing::new("test-credential".into())).unwrap();
        let err = save(&item, Zeroizing::new("invalid\nsecret".into())).unwrap_err();
        assert!(!err.message.contains("secret"));
        assert_eq!(read(&item).unwrap().unwrap().as_str(), "test-credential");
        remove(&item).unwrap();
        remove(&item).unwrap();
        assert!(read(&item).unwrap().is_none());
    }
}
