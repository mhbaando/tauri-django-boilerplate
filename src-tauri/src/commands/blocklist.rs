use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlockEntryDeviceDto {
    pub id: String,
    pub device_id: String,
    #[serde(default)]
    pub device_name: String,
    #[serde(default)]
    pub platform: String,
    #[serde(default)]
    pub os: String,
    #[serde(default)]
    pub os_version: String,
    #[serde(default)]
    pub app_version: String,
    #[serde(default)]
    pub mac_address: String,
    #[serde(default)]
    pub last_ip: Option<String>,
    #[serde(default)]
    pub last_used_at: Option<String>,
    #[serde(default)]
    pub user_email: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlockEntryDto {
    pub id: String,
    pub block_type: String,
    pub value: String,
    #[serde(default)]
    pub user: Option<String>,
    #[serde(default)]
    pub device: Option<BlockEntryDeviceDto>,
    #[serde(default = "default_block_count")]
    pub block_count: u64,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub batch_id: Option<String>,
    #[serde(default)]
    pub is_active: bool,
    #[serde(default)]
    pub expires_at: Option<String>,
    #[serde(default)]
    pub metadata: Value,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct BlocklistListInput {
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
    #[serde(default)]
    pub block_type: Option<String>,
    #[serde(default)]
    pub value: Option<String>,
    #[serde(default)]
    pub search: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
}

#[derive(Debug, Serialize)]
struct BlocklistListQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    block_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    value: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    status: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PaginatedBlockEntries {
    pub count: u64,
    pub results: Vec<BlockEntryDto>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct BlocklistBlockInput {
    pub block_type: String,
    pub value: String,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub expires_at: Option<String>,
}

#[derive(Debug, Serialize)]
struct BlockEntryCreatePayload {
    block_type: String,
    value: String,
    reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    expires_at: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct BlocklistIdInput {
    pub id: String,
}

#[derive(Debug, Serialize)]
pub struct UnblockResponse {
    pub unblocked: bool,
}

#[derive(Debug, Serialize)]
pub struct DeleteBlockResponse {
    pub deleted: bool,
}

fn default_block_count() -> u64 {
    1
}

fn validate_entry_id(id: &str) -> Result<String, ApiError> {
    let id = id.trim();
    if id.is_empty() || id.contains('/') || id.contains('?') || id.contains('#') {
        return Err(ApiError::decode("Invalid block entry id."));
    }
    Ok(id.to_string())
}

#[tauri::command]
pub async fn blocklist_list(
    session: State<'_, AuthSession>,
    input: BlocklistListInput,
) -> Result<PaginatedBlockEntries, ApiError> {
    let query = BlocklistListQuery {
        page: input.page,
        page_size: input.page_size,
        block_type: input
            .block_type
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty()),
        value: input
            .value
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty()),
        search: input
            .search
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty()),
        status: input
            .status
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty()),
    };
    session
        .get_with_query("/api/v1/security/blocklist/", &query)
        .await
}

#[tauri::command]
pub async fn blocklist_block(
    session: State<'_, AuthSession>,
    input: BlocklistBlockInput,
) -> Result<BlockEntryDto, ApiError> {
    let payload = BlockEntryCreatePayload {
        block_type: input.block_type,
        value: input.value,
        reason: if input.reason.trim().is_empty() {
            "manual".to_string()
        } else {
            input.reason.trim().to_string()
        },
        expires_at: input
            .expires_at
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty()),
    };
    session.post("/api/v1/security/blocklist/", &payload).await
}

#[tauri::command]
pub async fn blocklist_unblock(
    session: State<'_, AuthSession>,
    input: BlocklistIdInput,
) -> Result<UnblockResponse, ApiError> {
    let id = validate_entry_id(&input.id)?;
    let path = format!("/api/v1/security/blocklist/{id}/unblock/");
    let _entry: BlockEntryDto = session.post(&path, &serde_json::json!({})).await?;
    Ok(UnblockResponse { unblocked: true })
}

#[tauri::command]
pub async fn blocklist_delete(
    session: State<'_, AuthSession>,
    input: BlocklistIdInput,
) -> Result<DeleteBlockResponse, ApiError> {
    let id = validate_entry_id(&input.id)?;
    let path = format!("/api/v1/security/blocklist/{id}/");
    let _data: Value = session.delete(&path).await?;
    Ok(DeleteBlockResponse { deleted: true })
}
