use serde::{Deserialize, Serialize};
use serde_json::Value;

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
