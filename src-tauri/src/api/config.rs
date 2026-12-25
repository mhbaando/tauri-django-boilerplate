use std::env;

pub const DEFAULT_API_BASE_URL: &str = "http://127.0.0.1:8000";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ApiAuth {
    /// No Authorization header. Used by public endpoints such as auth.
    Public,
    /// Bearer JWT access token; optional device id for device-bound requests.
    Private {
        token: String,
        device_id: Option<String>,
    },
}

#[derive(Debug, Clone)]
pub struct ApiConfig {
    pub base_url: String,
    pub auth: ApiAuth,
}

impl ApiConfig {
    pub fn public() -> Self {
        Self {
            base_url: default_base_url(),
            auth: ApiAuth::Public,
        }
    }

    pub fn private(token: impl Into<String>) -> Self {
        Self {
            base_url: default_base_url(),
            auth: ApiAuth::Private {
                token: token.into(),
                device_id: None,
            },
        }
    }

    pub fn with_base_url(mut self, base_url: impl Into<String>) -> Self {
        self.base_url = base_url.into().trim_end_matches('/').to_string();
        self
    }

    pub fn with_device_id(mut self, device_id: impl Into<String>) -> Self {
        if let ApiAuth::Private {
            device_id: slot, ..
        } = &mut self.auth
        {
            *slot = Some(device_id.into());
        }
        self
    }

    pub fn as_private(&self, token: impl Into<String>) -> Self {
        Self {
            base_url: self.base_url.clone(),
            auth: ApiAuth::Private {
                token: token.into(),
                device_id: None,
            },
        }
    }
}

/// Central API base URL. Can be overridden for a dev backend or the future sidecar port.
pub fn default_base_url() -> String {
    env::var("BOILERPLATE_API_URL")
        .or_else(|_| env::var("VITE_API_BASE_URL"))
        .unwrap_or_else(|_| DEFAULT_API_BASE_URL.to_string())
        .trim_end_matches('/')
        .to_string()
}
