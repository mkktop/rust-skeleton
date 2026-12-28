use super::CommandError;
use std::{
    io::{Read, Write},
    sync::{
        Mutex,
        mpsc::{self, SyncSender, TryRecvError},
    },
    time::Duration,
};
use tauri::ipc::Channel;

static PORT: Mutex<Option<SyncSender<Vec<u8>>>> = Mutex::new(None);
const ERROR: CommandError = CommandError {
    code: "PORT",
    message: "串口不可用，请检查设备和波特率。",
};
const MAX_SEND: usize = 4096;

#[tauri::command]
pub async fn ports() -> Result<Vec<String>, CommandError> {
    tauri::async_runtime::spawn_blocking(|| {
        serialport::available_ports()
            .map(|items| items.into_iter().map(|item| item.port_name).collect())
            .map_err(|_| ERROR)
    })
    .await
    .map_err(|_| ERROR)?
}

#[tauri::command]
pub fn serial_send(data: Option<Vec<u8>>) -> Result<(), CommandError> {
    let mut slot = PORT.lock().map_err(|_| ERROR)?;
    if let Some(value) = data {
        if value.len() > MAX_SEND {
            return Err(CommandError {
                code: "PORT_DATA",
                message: "单次最多发送 4096 字节。",
            });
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
pub async fn serial_connect(
    port: String,
    baud: u32,
    events: Channel<(String, Vec<u8>)>,
) -> Result<(), CommandError> {
    if !(300..=4_000_000).contains(&baud) || !ports().await?.contains(&port) {
        return Err(ERROR);
    }
    let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(16);
    *PORT.lock().map_err(|_| ERROR)? = Some(tx);
    std::thread::spawn(move || {
        // Forward raw bytes. A read may end in the middle of a UTF-8 character, so only
        // the page, which sees the whole stream, can decode it without losing text.
        let send = |status: &str, data: &[u8]| events.send((status.into(), data.to_vec())).is_ok();
        let mut buf = [0; 4096];
        loop {
            if let Ok(mut device) = serialport::new(&port, baud)
                .timeout(Duration::from_millis(100))
                .open()
            {
                if !send("connected", &[]) {
                    return;
                }
                loop {
                    match rx.try_recv() {
                        Ok(bytes) => {
                            if device.write_all(&bytes).is_err() {
                                break;
                            }
                        }
                        Err(TryRecvError::Disconnected) => return,
                        Err(TryRecvError::Empty) => (),
                    }
                    match device.read(&mut buf) {
                        Ok(0) => break,
                        Ok(n) => {
                            if !send("data", &buf[..n]) {
                                return;
                            }
                        }
                        Err(e) if e.kind() == std::io::ErrorKind::TimedOut => (),
                        Err(_) => break,
                    }
                }
            }
            if !send("retry", &[]) {
                return;
            }
            // Never replay a stale write after reconnecting a device.
            loop {
                match rx.recv_timeout(Duration::from_secs(2)) {
                    Err(mpsc::RecvTimeoutError::Disconnected) => return,
                    Err(mpsc::RecvTimeoutError::Timeout) => break,
                    Ok(_) => (),
                }
            }
        }
    });
    Ok(())
}
