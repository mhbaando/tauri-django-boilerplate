use serde::{Deserialize, Serialize};
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;
use crate::commands::blocklist::types::{BlockEntryDto, PaginatedBlockEntries};

use super::common::validate_id;
use super::types::UserIdInput;

#[derive(Debug, Deserialize, Serialize)]
pub struct UserBlockInput {
    pub id: String,
    #[serde(default)]
    pub reason: String,
}

#[derive(Debug, Serialize)]
pub struct UserBlockResponse {
    pub blocked: bool,
}

#[derive(Debug, Serialize)]
pub struct UserUnblockResponse {
    pub unblocked: bool,
}

#[derive(Debug, Serialize)]
struct BlockUserPayload {
    block_type: &'static str,
    value: String,
    reason: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct BlocklistQuery {
    block_type: &'static str,
    value: String,
    status: &'static str,
}

#[tauri::command]
pub async fn user_block(
    session: State<'_, AuthSession>,
    input: UserBlockInput,
) -> Result<UserBlockResponse, ApiError> {
    let id = validate_id(&input.id)?;
    let payload = BlockUserPayload {
        block_type: "user",
        value: id,
        reason: if input.reason.trim().is_empty() {
            "manual".to_string()
        } else {
            input.reason.trim().to_string()
        },
    };
    let _created: BlockEntryDto = session
        .post("/api/v1/security/blocklist/", &payload)
        .await?;
    Ok(UserBlockResponse { blocked: true })
}

#[tauri::command]
pub async fn user_unblock(
    session: State<'_, AuthSession>,
    input: UserIdInput,
) -> Result<UserUnblockResponse, ApiError> {
    let id = validate_id(&input.id)?;
    let query = BlocklistQuery {
        block_type: "user",
        value: id,
        status: "active",
    };
    let listing: PaginatedBlockEntries = session
        .get_with_query("/api/v1/security/blocklist/", &query)
        .await?;
    let entry = listing.results.into_iter().next().ok_or_else(|| {
        ApiError::from_envelope(
            400,
            "No active block found for this user.",
            serde_json::json!([]),
        )
    })?;
    let path = format!("/api/v1/security/blocklist/{}/unblock/", entry.id);
    let _entry: BlockEntryDto = session.post(&path, &serde_json::json!({})).await?;
    Ok(UserUnblockResponse { unblocked: true })
}
