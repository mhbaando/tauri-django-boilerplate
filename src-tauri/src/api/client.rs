use std::sync::{Arc, RwLock};
use std::time::Duration;

use reqwest::{
    Client, Method, RequestBuilder,
    multipart::{Form, Part},
};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;

use super::{ApiAuth, ApiConfig, ApiError, UploadFile};
use crate::device::DeviceInfo;

#[derive(Clone)]
pub struct ApiClient {
    http: Client,
    config: ApiConfig,
    device_id: Arc<RwLock<String>>,
}

impl ApiClient {
    /// Client for unauthenticated/public endpoints (auth login, OTP, refresh, health).
    pub fn public() -> Result<Self, ApiError> {
        Self::new(ApiConfig::public())
    }

    /// Client for endpoints that require a device-bound JWT access token.
    pub fn private(token: impl Into<String>) -> Result<Self, ApiError> {
        Self::new(ApiConfig::private(token))
    }

    pub fn new(config: ApiConfig) -> Result<Self, ApiError> {
        let http = Client::builder()
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|error| {
                ApiError::network(format!("Could not initialize HTTP client: {error}"))
            })?;

        Ok(Self {
            http,
            config,
            device_id: Arc::new(RwLock::new(String::new())),
        })
    }

    pub fn config(&self) -> &ApiConfig {
        &self.config
    }

    /// Registers the persistent desktop device id used for headers on every request.
    pub fn set_device_id(&self, device_id: impl Into<String>) {
        if let Ok(mut slot) = self.device_id.write() {
            *slot = device_id.into().trim().to_string();
        }
    }

    pub fn device_id(&self) -> String {
        self.device_id
            .read()
            .map(|slot| slot.clone())
            .unwrap_or_default()
    }

    /// Reuses the connection pool and base URL with a private JWT config.
    pub fn as_private(&self, token: impl Into<String>) -> Self {
        Self {
            http: self.http.clone(),
            config: self.config.as_private(token),
            device_id: Arc::clone(&self.device_id),
        }
    }

    pub fn as_private_with_device(
        &self,
        token: impl Into<String>,
        device_id: impl Into<String>,
    ) -> Self {
        Self {
            http: self.http.clone(),
            config: self.config.as_private(token).with_device_id(device_id),
            device_id: Arc::clone(&self.device_id),
        }
    }

    pub async fn get<T: DeserializeOwned>(&self, path: &str) -> Result<T, ApiError> {
        let request = self.with_headers(self.http.get(self.endpoint(path)));
        self.send(request).await
    }

    pub async fn get_with_query<T: DeserializeOwned, Q: Serialize + ?Sized>(
        &self,
        path: &str,
        query: &Q,
    ) -> Result<T, ApiError> {
        let request = self.with_headers(self.http.get(self.endpoint(path)).query(query));
        self.send(request).await
    }

    pub async fn post<T: DeserializeOwned, B: Serialize + ?Sized>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, ApiError> {
        let request = self.with_headers(self.json_request(Method::POST, path, body));
        self.send(request).await
    }

    pub async fn post_with_headers<T: DeserializeOwned, B: Serialize + ?Sized>(
        &self,
        path: &str,
        body: &B,
        headers: &[(&str, &str)],
    ) -> Result<T, ApiError> {
        let mut request = self.json_request(Method::POST, path, body);
        for (name, value) in headers {
            if !is_reserved_device_header(name) {
                request = request.header(*name, *value);
            }
        }
        self.send(self.with_headers(request)).await
    }

    pub async fn put<T: DeserializeOwned, B: Serialize + ?Sized>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, ApiError> {
        self.send(self.with_headers(self.json_request(Method::PUT, path, body)))
            .await
    }

    pub async fn patch<T: DeserializeOwned, B: Serialize + ?Sized>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, ApiError> {
        self.send(self.with_headers(self.json_request(Method::PATCH, path, body)))
            .await
    }

    pub async fn delete<T: DeserializeOwned>(&self, path: &str) -> Result<T, ApiError> {
        let request = self.with_headers(self.http.delete(self.endpoint(path)));
        self.send(request).await
    }

    /// POST multipart form data. Text fields + one or more files.
    pub async fn post_multipart<T: DeserializeOwned>(
        &self,
        path: &str,
        fields: &[(&str, &str)],
        files: Vec<UploadFile>,
    ) -> Result<T, ApiError> {
        self.send_multipart(Method::POST, path, fields, files).await
    }

    /// PUT multipart form data. Text fields + one or more files.
    pub async fn put_multipart<T: DeserializeOwned>(
        &self,
        path: &str,
        fields: &[(&str, &str)],
        files: Vec<UploadFile>,
    ) -> Result<T, ApiError> {
        self.send_multipart(Method::PUT, path, fields, files).await
    }

    /// PATCH multipart form data. Text fields + one or more files.
    pub async fn patch_multipart<T: DeserializeOwned>(
        &self,
        path: &str,
        fields: &[(&str, &str)],
        files: Vec<UploadFile>,
    ) -> Result<T, ApiError> {
        self.send_multipart(Method::PATCH, path, fields, files)
            .await
    }

    async fn send_multipart<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        fields: &[(&str, &str)],
        files: Vec<UploadFile>,
    ) -> Result<T, ApiError> {
        let mut form = Form::new();
        for (name, value) in fields {
            form = form.text((*name).to_string(), (*value).to_string());
        }

        for file in files {
            let mut part = Part::bytes(file.bytes).file_name(file.file_name);
            if let Some(content_type) = file.content_type {
                part = part.mime_str(&content_type).map_err(|error| {
                    ApiError::decode(format!("Invalid multipart content type: {error}"))
                })?;
            }
            form = form.part(file.field, part);
        }

        let request = self.with_headers(
            self.http
                .request(method, self.endpoint(path))
                .multipart(form),
        );
        self.send(request).await
    }

    fn endpoint(&self, path: &str) -> String {
        format!(
            "{}/{}",
            self.config.base_url.trim_end_matches('/'),
            path.trim_start_matches('/')
        )
    }

    fn json_request<B: Serialize + ?Sized>(
        &self,
        method: Method,
        path: &str,
        body: &B,
    ) -> RequestBuilder {
        self.http.request(method, self.endpoint(path)).json(body)
    }

    /// Adds auth + device fingerprint headers to every request (public and private).
    fn with_headers(&self, request: RequestBuilder) -> RequestBuilder {
        let info = DeviceInfo::collect();
        let mut request = request;
        let mut effective_device_id = self.device_id();

        match &self.config.auth {
            ApiAuth::Public => {}
            ApiAuth::Private { token, device_id } => {
                request = request.bearer_auth(token);
                if let Some(id) = device_id.as_deref().filter(|id| !id.trim().is_empty()) {
                    effective_device_id = id.trim().to_string();
                }
            }
        }

        if !effective_device_id.is_empty() {
            request = request.header("X-Device-Id", effective_device_id);
        }
        if let Some(ip) = info.api_ip() {
            request = request.header("X-Device-IP", ip);
        }
        let mac = info.api_mac();
        if !mac.is_empty() {
            request = request.header("X-Device-MAC", mac);
        }
        if !info.os.is_empty() {
            request = request.header("X-Device-OS", info.os);
        }
        if !info.os_version.is_empty() {
            request = request.header("X-Device-OS-Version", info.os_version);
        }
        if !info.app_version.is_empty() {
            request = request.header("X-App-Version", info.app_version);
        }

        request
    }

    async fn send<T: DeserializeOwned>(&self, request: RequestBuilder) -> Result<T, ApiError> {
        let response = request.send().await.map_err(|error| {
            if error.is_timeout() {
                ApiError::network("The backend request timed out.")
            } else {
                ApiError::network(format!("Could not reach the backend: {error}"))
            }
        })?;

        let status = response.status().as_u16();
        let body = response.text().await.map_err(|error| {
            ApiError::network(format!("Could not read backend response: {error}"))
        })?;

        decode_envelope(status, &body)
    }
}

fn is_reserved_device_header(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "x-device-id"
            | "x-device-ip"
            | "x-device-mac"
            | "x-device-os"
            | "x-device-os-version"
            | "x-app-version"
    )
}

/// Decodes the project's `{error, Message, data}` envelope.
fn decode_envelope<T: DeserializeOwned>(status: u16, body: &str) -> Result<T, ApiError> {
    let trimmed = body.trim();
    if trimmed.is_empty() {
        return serde_json::from_value(Value::Null).map_err(|error| {
            ApiError::decode(format!("Backend returned an empty response: {error}"))
        });
    }

    let payload: Value = serde_json::from_str(trimmed).map_err(|_| {
        ApiError::decode(format!(
            "Backend returned a non-JSON response (HTTP {status})."
        ))
    })?;

    let envelope_error = payload
        .get("error")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let message = payload
        .get("Message")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    let data = payload.get("data").cloned().unwrap_or(Value::Null);

    if !(200..300).contains(&status) || envelope_error {
        let fallback = if status >= 500 {
            "The backend ran into an unexpected error."
        } else {
            "Request failed."
        };
        return Err(ApiError::from_envelope(
            status,
            message.unwrap_or_else(|| fallback.to_string()),
            data,
        ));
    }

    if !payload.is_object() || payload.get("data").is_none() {
        return Err(ApiError::decode(
            "The backend returned an unexpected response.",
        ));
    }

    serde_json::from_value(data)
        .map_err(|error| ApiError::decode(format!("Could not decode backend response: {error}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    #[derive(Debug, Deserialize, PartialEq)]
    struct Sample {
        value: i32,
    }

    #[test]
    fn decodes_success_envelope() {
        let result: Sample = decode_envelope(
            200,
            r#"{"error":false,"Message":"Success","data":{"value":7}}"#,
        )
        .expect("success envelope should decode");
        assert_eq!(result, Sample { value: 7 });
    }

    #[test]
    fn decodes_error_envelope_message_and_status() {
        let error = decode_envelope::<Sample>(
            403,
            r#"{"error":true,"Message":"Access denied.","data":[]}"#,
        )
        .expect_err("error envelope should fail");
        assert_eq!(error.status, Some(403));
        assert_eq!(error.message, "Access denied.");
        assert_eq!(error.data, serde_json::json!([]));
    }

    #[test]
    fn rejects_non_json_response() {
        let error = decode_envelope::<Sample>(500, "boom").expect_err("non-json should fail");
        assert_eq!(error.status, None);
        assert!(error.message.contains("non-JSON"));
    }
}
