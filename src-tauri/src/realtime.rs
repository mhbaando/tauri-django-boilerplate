use std::sync::Mutex;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter};
use tokio::time::sleep;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;

use crate::auth::AuthSession;

const EVENT_SECURITY_BLOCKED: &str = "security-blocked";
const EVENT_PERMISSIONS_UPDATED: &str = "permissions-updated";
const EVENT_REALTIME_STATUS: &str = "realtime-status";

const AUTH_TIMEOUT_SECS: u64 = 10;
const HEARTBEAT_SECS: u64 = 25;
const MAX_BACKOFF_SECS: u64 = 30;

pub struct RealtimeManager {
    task: Mutex<Option<tauri::async_runtime::JoinHandle<()>>>,
}

impl Default for RealtimeManager {
    fn default() -> Self {
        Self::new()
    }
}

impl RealtimeManager {
    pub fn new() -> Self {
        Self {
            task: Mutex::new(None),
        }
    }

    pub fn start(&self, app: AppHandle, session: AuthSession) {
        let mut guard = self.task.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(handle) = guard.take() {
            handle.abort();
        }
        let handle = tauri::async_runtime::spawn(async move {
            run_realtime_loop(app, session).await;
        });
        *guard = Some(handle);
    }

    pub fn stop(&self, app: &AppHandle) {
        if let Some(handle) = self.task.lock().unwrap_or_else(|e| e.into_inner()).take() {
            handle.abort();
        }
        emit_status(app, "unauthenticated", None);
    }
}

#[derive(Debug, Clone, Serialize)]
struct SecurityBlockedPayload {
    scope: String,
    message: String,
}

#[derive(Debug, Clone, Serialize)]
struct PermissionsUpdatedPayload {
    version: Value,
    permissions: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
struct RealtimeStatusPayload {
    state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    detail: Option<String>,
}

enum RealtimeExit {
    Blocked,
    Disconnected(String),
}

fn emit_status(app: &AppHandle, state: &'static str, detail: Option<String>) {
    let _ = app.emit(
        EVENT_REALTIME_STATUS,
        RealtimeStatusPayload { state, detail },
    );
}

fn websocket_url(base_url: &str) -> String {
    let base = base_url.trim_end_matches('/');
    let ws_base = if let Some(rest) = base.strip_prefix("https://") {
        format!("wss://{rest}")
    } else if let Some(rest) = base.strip_prefix("http://") {
        format!("ws://{rest}")
    } else {
        base.to_string()
    };
    format!("{ws_base}/ws/security/")
}

async fn run_realtime_loop(app: AppHandle, session: AuthSession) {
    let mut backoff = 2u64;
    log::info!("realtime: websocket loop started");

    loop {
        emit_status(&app, "connecting", None);

        let tokens = match session.ensure_tokens().await {
            Ok(Some(tokens)) => tokens,
            Ok(None) => {
                log::warn!("realtime: no stored tokens; stopping websocket loop");
                emit_status(&app, "unauthenticated", None);
                return;
            }
            Err(error) => {
                log::warn!("realtime: token refresh failed: {}", error.message);
                emit_status(&app, "disconnected", Some(error.message));
                sleep(Duration::from_secs(backoff)).await;
                backoff = (backoff * 2).min(MAX_BACKOFF_SECS);
                continue;
            }
        };

        let url = websocket_url(&session.client().config().base_url);
        log::info!("realtime: connecting to {url} device={}", tokens.device_id);
        match connect_and_listen(&app, &url, &tokens.access, &tokens.device_id).await {
            RealtimeExit::Blocked => {
                log::warn!("realtime: websocket blocked");
                emit_status(&app, "blocked", None);
                sleep(Duration::from_secs(MAX_BACKOFF_SECS)).await;
                backoff = 2;
            }
            RealtimeExit::Disconnected(reason) => {
                log::warn!("realtime: websocket disconnected: {reason}");
                emit_status(&app, "disconnected", Some(reason));
                sleep(Duration::from_secs(backoff)).await;
                backoff = (backoff * 2).min(MAX_BACKOFF_SECS);
            }
        }
    }
}

async fn connect_and_listen(
    app: &AppHandle,
    url: &str,
    access_token: &str,
    device_id: &str,
) -> RealtimeExit {
    let mut request = match url.into_client_request() {
        Ok(request) => request,
        Err(error) => return RealtimeExit::Disconnected(format!("Invalid WebSocket URL: {error}")),
    };
    request
        .headers_mut()
        .insert("Origin", HeaderValue::from_static("http://localhost"));

    let (stream, _) = match tokio::time::timeout(
        Duration::from_secs(AUTH_TIMEOUT_SECS),
        tokio_tungstenite::connect_async(request),
    )
    .await
    {
        Ok(Ok(pair)) => pair,
        Ok(Err(error)) => return RealtimeExit::Disconnected(error.to_string()),
        Err(_) => return RealtimeExit::Disconnected("WebSocket connection timed out".to_string()),
    };

    let (mut write, mut read) = stream.split();
    let auth_message = json!({
        "type": "authenticate",
        "token": access_token,
        "device_id": device_id,
    });
    if let Err(error) = write
        .send(Message::Text(auth_message.to_string().into()))
        .await
    {
        return RealtimeExit::Disconnected(error.to_string());
    }

    // Wait for the authentication acknowledgement before entering the live loop.
    let authenticated = match tokio::time::timeout(auth_timeout(), read.next()).await {
        Ok(Some(Ok(Message::Text(text)))) => {
            let value: Value = match serde_json::from_str(&text) {
                Ok(value) => value,
                Err(_) => {
                    return RealtimeExit::Disconnected(
                        "Invalid WebSocket auth response".to_string(),
                    );
                }
            };
            match value.get("type").and_then(Value::as_str) {
                Some("security.authenticated") => true,
                Some("security.error") => {
                    let message = value
                        .get("message")
                        .and_then(Value::as_str)
                        .unwrap_or("WebSocket authentication failed.")
                        .to_string();
                    return RealtimeExit::Disconnected(message);
                }
                _ => false,
            }
        }
        Ok(Some(Ok(Message::Close(_)))) => {
            return RealtimeExit::Disconnected(
                "WebSocket closed during authentication".to_string(),
            );
        }
        Ok(Some(Ok(_))) => false,
        Ok(Some(Err(error))) => return RealtimeExit::Disconnected(error.to_string()),
        Ok(None) => {
            return RealtimeExit::Disconnected(
                "WebSocket closed during authentication".to_string(),
            );
        }
        Err(_) => {
            return RealtimeExit::Disconnected("WebSocket authentication timed out".to_string());
        }
    };

    if !authenticated {
        return RealtimeExit::Disconnected("WebSocket authentication failed".to_string());
    }
    emit_status(app, "authenticated", None);

    let mut awaiting_pong = false;
    loop {
        match tokio::time::timeout(Duration::from_secs(HEARTBEAT_SECS), read.next()).await {
            Err(_) => {
                if awaiting_pong {
                    return RealtimeExit::Disconnected("WebSocket heartbeat timed out".to_string());
                }
                awaiting_pong = true;
                if let Err(error) = write
                    .send(Message::Text(json!({"type": "ping"}).to_string().into()))
                    .await
                {
                    return RealtimeExit::Disconnected(error.to_string());
                }
            }
            Ok(None) => return RealtimeExit::Disconnected("WebSocket closed".to_string()),
            Ok(Some(Err(error))) => return RealtimeExit::Disconnected(error.to_string()),
            Ok(Some(Ok(Message::Ping(payload)))) => {
                let _ = write.send(Message::Pong(payload)).await;
            }
            Ok(Some(Ok(Message::Close(_)))) => {
                return RealtimeExit::Disconnected("WebSocket closed".to_string());
            }
            Ok(Some(Ok(Message::Text(text)))) => {
                let value: Value = match serde_json::from_str(&text) {
                    Ok(value) => value,
                    Err(_) => continue,
                };
                match value.get("type").and_then(Value::as_str) {
                    Some("pong") => awaiting_pong = false,
                    Some("security.blocked") => {
                        let payload = SecurityBlockedPayload {
                            scope: value
                                .get("scope")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string(),
                            message: value
                                .get("message")
                                .and_then(Value::as_str)
                                .unwrap_or("Access denied.")
                                .to_string(),
                        };
                        let _ = app.emit(EVENT_SECURITY_BLOCKED, payload);
                        return RealtimeExit::Blocked;
                    }
                    Some("permissions.updated") => {
                        let permissions: Vec<String> = value
                            .get("permissions")
                            .and_then(Value::as_array)
                            .map(|items| {
                                items
                                    .iter()
                                    .filter_map(Value::as_str)
                                    .map(str::to_string)
                                    .collect()
                            })
                            .unwrap_or_default();
                        log::info!(
                            "realtime: permissions updated version={:?} count={}",
                            value.get("version").cloned().unwrap_or(Value::Null),
                            permissions.len()
                        );
                        let payload = PermissionsUpdatedPayload {
                            version: value.get("version").cloned().unwrap_or(Value::Null),
                            permissions,
                        };
                        let _ = app.emit(EVENT_PERMISSIONS_UPDATED, payload);
                        awaiting_pong = false;
                    }
                    Some("security.authenticated") => {
                        emit_status(app, "authenticated", None);
                    }
                    Some("security.error") => {
                        let message = value
                            .get("message")
                            .and_then(Value::as_str)
                            .unwrap_or("WebSocket error.")
                            .to_string();
                        return RealtimeExit::Disconnected(message);
                    }
                    _ => {}
                }
            }
            Ok(Some(Ok(_))) => {}
        }
    }
}

fn auth_timeout() -> Duration {
    Duration::from_secs(AUTH_TIMEOUT_SECS)
}

#[cfg(test)]
mod tests {
    use super::websocket_url;

    #[test]
    fn converts_http_and_https_base_urls() {
        assert_eq!(
            websocket_url("http://127.0.0.1:8000/"),
            "ws://127.0.0.1:8000/ws/security/"
        );
        assert_eq!(
            websocket_url("https://api.example.com"),
            "wss://api.example.com/ws/security/"
        );
    }
}
