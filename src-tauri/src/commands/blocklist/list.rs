use serde::Serialize;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::types::{BlocklistListInput, PaginatedBlockEntries};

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
