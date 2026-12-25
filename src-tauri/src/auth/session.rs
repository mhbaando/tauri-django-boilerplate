use std::future::Future;
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::sync::Mutex;
use tokio::time::sleep;

use crate::api::{ApiClient, ApiError, UploadFile};

use super::jwt::needs_refresh;
use super::secure_store::{SecureTokenStore, StoredTokens};

const ACCESS_REFRESH_SKEW_SECONDS: u64 = 30;
const BOOT_TIMEOUT_SECONDS: u64 = 4;
const BOOT_MAX_WAIT_SECONDS: u64 = 8;
const BOOT_RETRY_DELAY_MS: u64 = 300;

#[derive(Debug, Serialize)]
struct RefreshBody<'a> {
    refresh: &'a str,
}

#[derive(Debug, Deserialize)]
struct RefreshResponse {
    access: String,
    refresh: String,
}

#[derive(Debug, Deserialize)]
struct SessionStatusResponse {
    authenticated: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BootStatus {
    Blocked,
    Unauthenticated,
    Authenticated,
}

/// Owns secure token lifecycle and creates device-bound private clients.
/// Tokens live only in the OS credential store; every request gets fresh
/// device fingerprint headers from the central `ApiClient`.
#[derive(Clone)]
pub struct AuthSession {
    client: ApiClient,
    store: Arc<SecureTokenStore>,
    refresh_lock: Arc<Mutex<()>>,
    reset_token: Arc<StdMutex<Option<StoredResetToken>>>,
}

#[derive(Clone)]
struct StoredResetToken {
    device_id: String,
    token: String,
}

impl AuthSession {
    pub fn new(client: ApiClient) -> Self {
        Self {
            client,
            store: Arc::new(SecureTokenStore::new()),
            refresh_lock: Arc::new(Mutex::new(())),
            reset_token: Arc::new(StdMutex::new(None)),
        }
    }

    pub fn client(&self) -> &ApiClient {
        &self.client
    }

    pub fn set_device_id(&self, device_id: impl Into<String>) {
        self.client.set_device_id(device_id);
    }

    pub fn device_id(&self) -> String {
        self.client.device_id()
    }

    pub async fn save_tokens(&self, access: &str, refresh: &str) -> Result<(), ApiError> {
        let device_id = self.device_id();
        let tokens = StoredTokens {
            device_id,
            access: access.to_string(),
            refresh: refresh.to_string(),
        };
        self.store.save(&tokens)
    }

    pub async fn logout(&self) -> Result<(), ApiError> {
        self.clear_reset_token();
        let device_id = self.device_id();
        if device_id.is_empty() {
            return Ok(());
        }
        self.store.clear(&device_id)
    }

    /// Keeps the short-lived password-reset token in process memory only;
    /// it is bound to this device's id and never returned to the frontend.
    pub fn save_reset_token(&self, token: &str) -> Result<(), ApiError> {
        let device_id = self.device_id();
        if device_id.is_empty() {
            return Err(ApiError::unauthorized("Device identity is not registered."));
        }
        let mut guard = self
            .reset_token
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        *guard = Some(StoredResetToken {
            device_id,
            token: token.to_string(),
        });
        Ok(())
    }

    pub fn get_reset_token(&self) -> Option<String> {
        let device_id = self.device_id();
        let guard = self
            .reset_token
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        guard
            .as_ref()
            .filter(|stored| stored.device_id == device_id)
            .map(|stored| stored.token.clone())
    }

    pub fn clear_reset_token(&self) {
        let mut guard = self
            .reset_token
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        *guard = None;
    }

    fn load_tokens(&self) -> Result<Option<StoredTokens>, ApiError> {
        let device_id = self.device_id();
        if device_id.is_empty() {
            return Ok(None);
        }
        self.store.load(&device_id)
    }

    /// Ensures there is a usable access token, refreshing it when expired/near expiry.
    pub async fn ensure_tokens(&self) -> Result<Option<StoredTokens>, ApiError> {
        let Some(tokens) = self.load_tokens()? else {
            return Ok(None);
        };
        if tokens.device_id != self.device_id() {
            return Err(ApiError::storage(
                "Stored secure session belongs to a different device.",
            ));
        }
        if !needs_refresh(&tokens.access, ACCESS_REFRESH_SKEW_SECONDS) {
            return Ok(Some(tokens));
        }

        let _guard = self.refresh_lock.lock().await;
        let Some(tokens) = self.load_tokens()? else {
            return Ok(None);
        };
        if !needs_refresh(&tokens.access, ACCESS_REFRESH_SKEW_SECONDS) {
            return Ok(Some(tokens));
        }
        let refreshed = self.refresh_tokens(tokens).await?;
        Ok(Some(refreshed))
    }

    /// Explicit refresh used by the session status/auth-refresh command.
    pub async fn refresh_now(&self) -> Result<StoredTokens, ApiError> {
        let _guard = self.refresh_lock.lock().await;
        let tokens = self
            .load_tokens()?
            .ok_or_else(|| ApiError::from_envelope(401, "Authentication required.", json!([])))?;
        self.refresh_tokens(tokens).await
    }

    async fn refresh_tokens(&self, tokens: StoredTokens) -> Result<StoredTokens, ApiError> {
        let body = RefreshBody {
            refresh: &tokens.refresh,
        };
        let response = self
            .client
            .post::<RefreshResponse, _>("/api/v1/auth/token/refresh/", &body)
            .await;

        match response {
            Ok(response) => {
                let stored = StoredTokens {
                    device_id: tokens.device_id,
                    access: response.access,
                    refresh: response.refresh,
                };
                self.store.save(&stored)?;
                Ok(stored)
            }
            Err(error) => {
                let token_invalid = error.status == Some(401)
                    || (error.status == Some(403) && !is_blocked_error(&error));
                if token_invalid {
                    // Refresh token is no longer valid: clear it so the user signs in again.
                    let _ = self.store.clear(&tokens.device_id);
                }
                Err(error)
            }
        }
    }

    async fn refreshed_after_auth_error(
        &self,
        stale_access: &str,
    ) -> Result<StoredTokens, ApiError> {
        let _guard = self.refresh_lock.lock().await;
        let tokens = self
            .load_tokens()?
            .ok_or_else(|| ApiError::from_envelope(401, "Authentication required.", json!([])))?;

        // Another concurrent request may already have refreshed while we waited.
        if tokens.access != stale_access
            && !needs_refresh(&tokens.access, ACCESS_REFRESH_SKEW_SECONDS)
        {
            return Ok(tokens);
        }
        self.refresh_tokens(tokens).await
    }

    /// Splash bootstrap: block check + session validation + automatic refresh.
    /// Retries transient network failures while tokens are present so restarting
    /// the desktop before Django is ready does not bounce the user to login.
    pub async fn bootstrap(&self) -> BootStatus {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(BOOT_MAX_WAIT_SECONDS);
        loop {
            let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
            if remaining.is_zero() {
                return BootStatus::Unauthenticated;
            }
            let attempt_timeout = remaining.min(Duration::from_secs(BOOT_TIMEOUT_SECONDS));
            match tokio::time::timeout(attempt_timeout, self.bootstrap_inner()).await {
                Ok(Some(status)) => return status,
                Ok(None) | Err(_) => {
                    if tokio::time::Instant::now() >= deadline {
                        return BootStatus::Unauthenticated;
                    }
                    sleep(Duration::from_millis(BOOT_RETRY_DELAY_MS)).await;
                }
            }
        }
    }

    async fn bootstrap_inner(&self) -> Option<BootStatus> {
        match self.load_tokens() {
            Ok(Some(_)) => self.bootstrap_with_tokens().await,
            Ok(None) => Some(self.check_public_access().await),
            Err(_) => Some(BootStatus::Unauthenticated),
        }
    }

    async fn check_public_access(&self) -> BootStatus {
        match self
            .client
            .get::<SessionStatusResponse>("/api/v1/auth/session/status/")
            .await
        {
            Ok(response) if response.authenticated => BootStatus::Authenticated,
            Ok(_) => BootStatus::Unauthenticated,
            Err(error) if is_blocked_error(&error) => BootStatus::Blocked,
            Err(_) => BootStatus::Unauthenticated,
        }
    }

    async fn fetch_private_status(&self) -> Result<SessionStatusResponse, ApiError> {
        self.get::<SessionStatusResponse>("/api/v1/auth/session/status/")
            .await
    }

    async fn bootstrap_with_tokens(&self) -> Option<BootStatus> {
        match self.ensure_tokens().await {
            Ok(Some(_)) => {}
            Ok(None) => return Some(self.check_public_access().await),
            Err(error) if is_blocked_error(&error) => return Some(BootStatus::Blocked),
            Err(error) if is_network_error(&error) => return None,
            Err(_) => return Some(BootStatus::Unauthenticated),
        }

        match self.fetch_private_status().await {
            Ok(response) if response.authenticated => Some(BootStatus::Authenticated),
            Ok(_) => self.retry_with_forced_refresh().await,
            Err(error) if is_blocked_error(&error) => Some(BootStatus::Blocked),
            Err(error) if is_network_error(&error) => None,
            Err(error) if is_token_auth_error(&error) => {
                self.clear_local_tokens().await;
                Some(BootStatus::Unauthenticated)
            }
            Err(_) => Some(BootStatus::Unauthenticated),
        }
    }

    async fn retry_with_forced_refresh(&self) -> Option<BootStatus> {
        match self.refresh_now().await {
            Ok(_) => match self.fetch_private_status().await {
                Ok(response) if response.authenticated => Some(BootStatus::Authenticated),
                Ok(_) => {
                    self.clear_local_tokens().await;
                    Some(BootStatus::Unauthenticated)
                }
                Err(error) if is_blocked_error(&error) => Some(BootStatus::Blocked),
                Err(error) if is_network_error(&error) => None,
                Err(_) => Some(BootStatus::Unauthenticated),
            },
            Err(error) if is_blocked_error(&error) => Some(BootStatus::Blocked),
            Err(error) if is_network_error(&error) => None,
            Err(error) if is_token_auth_error(&error) => {
                self.clear_local_tokens().await;
                Some(BootStatus::Unauthenticated)
            }
            Err(_) => Some(BootStatus::Unauthenticated),
        }
    }

    async fn clear_local_tokens(&self) {
        let device_id = self.device_id();
        if !device_id.is_empty() {
            let _ = self.store.clear(&device_id);
        }
    }

    pub async fn private_client(&self) -> Result<ApiClient, ApiError> {
        let tokens = self
            .ensure_tokens()
            .await?
            .ok_or_else(|| ApiError::from_envelope(401, "Authentication required.", json!([])))?;
        Ok(self
            .client
            .as_private_with_device(tokens.access, tokens.device_id))
    }

    /// Runs a device-bound private request with automatic one-time refresh/retry.
    pub async fn private_request<T, F, Fut>(&self, operation: F) -> Result<T, ApiError>
    where
        F: Fn(ApiClient) -> Fut,
        Fut: Future<Output = Result<T, ApiError>>,
    {
        let tokens = self
            .ensure_tokens()
            .await?
            .ok_or_else(|| ApiError::from_envelope(401, "Authentication required.", json!([])))?;
        let stale_access = tokens.access.clone();
        let client = self
            .client
            .as_private_with_device(tokens.access, tokens.device_id);

        match operation(client).await {
            Ok(value) => Ok(value),
            Err(error) if is_token_auth_error(&error) => {
                let refreshed = self.refreshed_after_auth_error(&stale_access).await?;
                let client = self
                    .client
                    .as_private_with_device(refreshed.access, refreshed.device_id);
                operation(client).await
            }
            Err(error) => Err(error),
        }
    }

    pub async fn get<T: DeserializeOwned>(&self, path: &str) -> Result<T, ApiError> {
        self.private_request(|client| async move { client.get::<T>(path).await })
            .await
    }

    pub async fn get_with_query<T: DeserializeOwned, Q: Serialize + Sync>(
        &self,
        path: &str,
        query: &Q,
    ) -> Result<T, ApiError> {
        self.private_request(
            |client| async move { client.get_with_query::<T, Q>(path, query).await },
        )
        .await
    }

    pub async fn post<T: DeserializeOwned, B: Serialize + Sync>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, ApiError> {
        self.private_request(|client| async move { client.post::<T, B>(path, body).await })
            .await
    }

    pub async fn put<T: DeserializeOwned, B: Serialize + Sync>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, ApiError> {
        self.private_request(|client| async move { client.put::<T, B>(path, body).await })
            .await
    }

    pub async fn patch<T: DeserializeOwned, B: Serialize + Sync>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, ApiError> {
        self.private_request(|client| async move { client.patch::<T, B>(path, body).await })
            .await
    }

    pub async fn delete<T: DeserializeOwned>(&self, path: &str) -> Result<T, ApiError> {
        self.private_request(|client| async move { client.delete::<T>(path).await })
            .await
    }

    pub async fn post_multipart<T: DeserializeOwned>(
        &self,
        path: &str,
        fields: &[(&str, &str)],
        files: Vec<UploadFile>,
    ) -> Result<T, ApiError> {
        let fields: Vec<(String, String)> = fields
            .iter()
            .map(|(name, value)| (name.to_string(), value.to_string()))
            .collect();
        let path = path.to_string();

        self.private_request(move |client| {
            let path = path.clone();
            let fields = fields.clone();
            let files = files.clone();
            async move {
                let borrow_fields: Vec<(&str, &str)> = fields
                    .iter()
                    .map(|(name, value)| (name.as_str(), value.as_str()))
                    .collect();
                client
                    .post_multipart::<T>(&path, &borrow_fields, files)
                    .await
            }
        })
        .await
    }

    pub async fn patch_multipart<T: DeserializeOwned>(
        &self,
        path: &str,
        fields: &[(&str, &str)],
        files: Vec<UploadFile>,
    ) -> Result<T, ApiError> {
        let fields: Vec<(String, String)> = fields
            .iter()
            .map(|(name, value)| (name.to_string(), value.to_string()))
            .collect();
        let path = path.to_string();

        self.private_request(move |client| {
            let path = path.clone();
            let fields = fields.clone();
            let files = files.clone();
            async move {
                let borrow_fields: Vec<(&str, &str)> = fields
                    .iter()
                    .map(|(name, value)| (name.as_str(), value.as_str()))
                    .collect();
                client
                    .patch_multipart::<T>(&path, &borrow_fields, files)
                    .await
            }
        })
        .await
    }
}

fn is_network_error(error: &ApiError) -> bool {
    error.status.is_none()
        && (error.message.starts_with("Could not reach")
            || error.message.starts_with("Could not read backend")
            || error.message.contains("timed out"))
}

fn is_blocked_error(error: &ApiError) -> bool {
    error.status == Some(403) && error.message.trim().eq_ignore_ascii_case("Access denied.")
}

fn is_token_auth_error(error: &ApiError) -> bool {
    match error.status {
        Some(401) => true,
        Some(403) => {
            let message = error.message.to_ascii_lowercase();
            message.contains("token") || message.contains("expired")
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifies_refreshable_auth_errors() {
        assert!(is_token_auth_error(&ApiError::from_envelope(
            401,
            "Authentication credentials were not provided.",
            json!([]),
        )));
        assert!(is_token_auth_error(&ApiError::from_envelope(
            403,
            "Token is invalid or expired",
            json!([]),
        )));
        assert!(!is_token_auth_error(&ApiError::from_envelope(
            403,
            "You do not have permission to perform this action.",
            json!([]),
        )));
        assert!(is_blocked_error(&ApiError::from_envelope(
            403,
            "Access denied.",
            json!([]),
        )));
        assert!(!is_blocked_error(&ApiError::from_envelope(
            403,
            "You do not have permission to perform this action.",
            json!([]),
        )));
        assert!(is_network_error(&ApiError::network(
            "Could not reach the backend: connection refused"
        )));
        assert!(!is_network_error(&ApiError::from_envelope(
            401,
            "Authentication required.",
            json!([]),
        )));
    }
}
