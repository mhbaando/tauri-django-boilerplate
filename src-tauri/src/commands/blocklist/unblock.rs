use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::common::validate_entry_id;
use super::types::{BlockEntryDto, BlocklistIdInput, UnblockResponse};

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
