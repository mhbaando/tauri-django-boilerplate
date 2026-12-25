use std::fmt;

use serde::Serialize;
use serde_json::Value;

/// Serialized to the frontend when a Tauri command rejects.
#[derive(Debug, Clone, Serialize)]
pub struct ApiError {
    pub status: Option<u16>,
    pub message: String,
    pub data: Value,
}

impl ApiError {
    pub fn network(message: impl Into<String>) -> Self {
        Self {
            status: None,
            message: message.into(),
            data: Value::Array(Vec::new()),
        }
    }

    pub fn decode(message: impl Into<String>) -> Self {
        Self {
            status: None,
            message: message.into(),
            data: Value::Array(Vec::new()),
        }
    }

    pub fn unauthorized(message: impl Into<String>) -> Self {
        Self {
            status: Some(401),
            message: message.into(),
            data: Value::Array(Vec::new()),
        }
    }

    pub fn storage(message: impl Into<String>) -> Self {
        Self {
            status: None,
            message: message.into(),
            data: Value::Array(Vec::new()),
        }
    }

    pub fn from_envelope(status: u16, message: impl Into<String>, data: Value) -> Self {
        Self {
            status: Some(status),
            message: message.into(),
            data,
        }
    }
}

impl fmt::Display for ApiError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}", self.message)
    }
}

impl std::error::Error for ApiError {}
