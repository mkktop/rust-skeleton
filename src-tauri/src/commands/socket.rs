use super::CommandError;
use futures_util::{SinkExt, StreamExt};
use std::{sync::Mutex, time::Duration};
use tauri::ipc::Channel;
use tokio::{
    sync::mpsc,
    time::{interval, timeout},
};
use tokio_tungstenite::{
    connect_async_with_config,
    tungstenite::{Message, protocol::WebSocketConfig},
};

static SOCKET: Mutex<Option<mpsc::Sender<String>>> = Mutex::new(None);
const ERROR: CommandError = CommandError {
    code: "SOCKET",
    message: "请检查 WebSocket 配置或连接。",
};

fn endpoint() -> Option<tauri::Url> {
    let url = tauri::Url::parse(option_env!("APP_WS_URL")?).ok()?;
    (url.scheme() == "wss"
        && url.has_host()
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none())
    .then_some(url)
}

#[tauri::command]
pub fn socket_send(text: Option<String>) -> Result<(), CommandError> {
    let mut slot = SOCKET.lock().map_err(|_| ERROR)?;
    if let Some(value) = text {
        if value.len() > 65536 {
            return Err(ERROR);
        }
        slot.as_ref()
            .ok_or(ERROR)?
            .try_send(value)
            .map_err(|_| ERROR)?;
    } else {
        *slot = None;
    }
    Ok(())
}

#[tauri::command]
pub fn socket_connect(events: Channel<(String, String)>) -> Result<(), CommandError> {
    let url = endpoint().ok_or(ERROR)?;
    let _ = super::transport::client().map_err(|_| ERROR)?;
    let (tx, mut rx) = mpsc::channel::<String>(16);
    *SOCKET.lock().map_err(|_| ERROR)? = Some(tx);
    tauri::async_runtime::spawn(async move {
        let send = |status: &str, data: String| events.send((status.into(), data)).is_ok();
        let mut delay = 1;
        loop {
            let config = WebSocketConfig::default()
                .max_message_size(Some(65536))
                .max_frame_size(Some(65536));
            let connect = connect_async_with_config(url.as_str(), Some(config), false);
            let connection = tokio::select! {
                incoming = rx.recv() => { if incoming.is_none() { return; } continue; }
                result = timeout(Duration::from_secs(10),connect) => result,
            };
            if let Ok(Ok((mut ws, _))) = connection {
                delay = 1;
                if !send("connected", String::new()) {
                    return;
                }
                let mut ping = interval(Duration::from_secs(20));
                let mut waiting = false;
                loop {
                    let outbound = tokio::select! {
                        _ = ping.tick() => {
                            if waiting { break; }
                            waiting = true;
                            Message::Ping(Default::default())
                        }
                        input = rx.recv() => match input {
                            Some(value) => Message::Text(value.into()),
                            None => return,
                        },
                        message = ws.next() => match message {
                            Some(Ok(Message::Text(value))) => {
                                if !send("data",value.to_string()) { return; }
                                continue;
                            }
                            Some(Ok(Message::Pong(_))) => { waiting = false; continue; }
                            Some(Ok(Message::Ping(bytes))) => Message::Pong(bytes),
                            None | Some(Err(_)) | Some(Ok(Message::Close(_))) => break,
                            _ => continue,
                        }
                    };
                    if !matches!(
                        timeout(Duration::from_secs(5), ws.send(outbound)).await,
                        Ok(Ok(()))
                    ) {
                        break;
                    }
                }
            }
            if !send("retry", String::new()) {
                return;
            }
            while let Ok(value) = timeout(Duration::from_secs(delay), rx.recv()).await {
                if value.is_none() {
                    return;
                }
            }
            delay = (delay * 2).min(30);
        }
    });
    Ok(())
}
