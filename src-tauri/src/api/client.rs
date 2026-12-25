use std::time::Duration;

use reqwest::{
    Client, Method, RequestBuilder,
    multipart::{Form, Part},
};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;

use super::{ApiAuth, ApiConfig, ApiError, UploadFile};

#[derive(Clone)]
pub struct ApiClient {
    http: Client,
    config: ApiConfig,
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

        Ok(Self { http, config })
    }

    pub fn config(&self) -> &ApiConfig {
        &self.config
    }

    /// Reuses the connection pool and base URL with a private JWT config.
    pub fn as_private(&self, token: impl Into<String>) -> Self {
        Self {
            http: self.http.clone(),
            config: self.config.as_private(token),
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
        }
    }

    pub async fn get<T: DeserializeOwned>(&self, path: &str) -> Result<T, ApiError> {
        let request = self.apply_auth(self.http.get(self.endpoint(path)));
        self.send(request).await
    }

    pub async fn get_with_query<T: DeserializeOwned, Q: Serialize + ?Sized>(
        &self,
        path: &str,
        query: &Q,
    ) -> Result<T, ApiError> {
        let request = self.apply_auth(self.http.get(self.endpoint(path)).query(query));
        self.send(request).await
    }

    pub async fn post<T: DeserializeOwned, B: Serialize + ?Sized>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, ApiError> {
        let request = self.apply_auth(
            self.http
                .request(Method::POST, self.endpoint(path))
                .json(body),
        );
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
            request = request.header(*name, *value);
        }
        self.send(request).await
    }

    pub async fn put<T: DeserializeOwned, B: Serialize + ?Sized>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, ApiError> {
        self.send(self.json_request(Method::PUT, path, body)).await
    }

    pub async fn patch<T: DeserializeOwned, B: Serialize + ?Sized>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, ApiError> {
        self.send(self.json_request(Method::PATCH, path, body))
            .await
    }

    pub async fn delete<T: DeserializeOwned>(&self, path: &str) -> Result<T, ApiError> {
        let request = self.apply_auth(self.http.delete(self.endpoint(path)));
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

        let request = self.apply_auth(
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
        self.apply_auth(self.http.request(method, self.endpoint(path)).json(body))
    }

    fn apply_auth(&self, request: RequestBuilder) -> RequestBuilder {
        match &self.config.auth {
            ApiAuth::Public => request,
            ApiAuth::Private { token, device_id } => {
                let mut request = request.bearer_auth(token);
                if let Some(device_id) = device_id {
                    request = request.header("X-Device-Id", device_id);
                }
                request
            }
        }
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
