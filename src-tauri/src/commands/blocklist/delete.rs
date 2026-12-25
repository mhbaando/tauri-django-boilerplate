use serde_json::Value;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::common::validate_entry_id;
use super::types::{BlocklistIdInput, DeleteBlockResponse};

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
