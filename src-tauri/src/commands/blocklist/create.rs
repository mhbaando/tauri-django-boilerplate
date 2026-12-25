use serde::Serialize;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::types::{BlockEntryDto, BlocklistBlockInput};

#[derive(Debug, Serialize)]
struct BlockEntryCreatePayload {
    block_type: String,
    value: String,
    reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    expires_at: Option<String>,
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
