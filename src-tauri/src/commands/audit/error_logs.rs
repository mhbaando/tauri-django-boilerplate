use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::common::clean_filter;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ErrorLogDto {
    pub id: String,
    #[serde(default)]
    pub severity: String,
    #[serde(default)]
    pub error_type: String,
    #[serde(default)]
    pub exception_class: String,
    #[serde(default)]
    pub message: String,
    #[serde(default)]
    pub status_code: Option<i64>,
    #[serde(default)]
    pub method: String,
    #[serde(default)]
    pub path: String,
    #[serde(default)]
    pub actor: Option<String>,
    #[serde(default)]
    pub actor_email: String,
    #[serde(default)]
    pub ip_address: Option<String>,
    #[serde(default)]
    pub device_id: String,
    #[serde(default)]
    pub device_ip: Option<String>,
    #[serde(default)]
    pub mac_address: String,
    #[serde(default)]
    pub os: String,
    #[serde(default)]
    pub os_version: String,
    #[serde(default)]
    pub app_version: String,
    #[serde(default)]
    pub request_id: Option<String>,
    #[serde(default)]
    pub traceback: String,
    #[serde(default)]
    pub metadata: Value,
    pub created_at: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct ErrorLogListInput {
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
    #[serde(default)]
    pub search: Option<String>,
    #[serde(default)]
    pub error_type: Option<String>,
    #[serde(default)]
    pub severity: Option<String>,
    #[serde(default)]
    pub actor_email: Option<String>,
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default)]
    pub method: Option<String>,
    #[serde(default)]
    pub status_code: Option<i64>,
    #[serde(default)]
    pub request_id: Option<String>,
    #[serde(default)]
    pub user_id: Option<String>,
}

#[derive(Debug, Serialize)]
struct ErrorLogListQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    severity: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    actor_email: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    method: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    status_code: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    request_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    user_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PaginatedErrorLogs {
    pub count: u64,
    pub results: Vec<ErrorLogDto>,
}

#[tauri::command]
pub async fn error_logs_list(
    session: State<'_, AuthSession>,
    input: ErrorLogListInput,
) -> Result<PaginatedErrorLogs, ApiError> {
    let query = ErrorLogListQuery {
        page: input.page,
        page_size: input.page_size,
        search: clean_filter(input.search),
        error_type: clean_filter(input.error_type),
        severity: clean_filter(input.severity),
        actor_email: clean_filter(input.actor_email),
        path: clean_filter(input.path),
        method: clean_filter(input.method),
        status_code: input.status_code,
        request_id: clean_filter(input.request_id),
        user_id: clean_filter(input.user_id),
    };
    session
        .get_with_query("/api/v1/audit/errors/", &query)
        .await
}
