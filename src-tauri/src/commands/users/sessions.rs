use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::common::{clean_option, validate_id};
use super::types::{PaginatedUserSessions, UserSessionsListInput};

#[derive(Debug, Serialize)]
struct UserSessionsListQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct UserSessionActionInput {
    pub user_id: String,
    pub session_id: String,
}

#[derive(Debug, Serialize)]
pub struct UserSessionBlockResponse {
    pub blocked: bool,
}

#[derive(Debug, Serialize)]
pub struct UserSessionUnblockResponse {
    pub unblocked: bool,
}

#[tauri::command]
pub async fn user_sessions_list(
    session: State<'_, AuthSession>,
    input: UserSessionsListInput,
) -> Result<PaginatedUserSessions, ApiError> {
    let id = validate_id(&input.id)?;
    let query = UserSessionsListQuery {
        page: input.page,
        page_size: input.page_size,
        status: clean_option(input.status),
        search: clean_option(input.search),
    };
    session
        .get_with_query(&format!("/api/v1/users/{id}/sessions/"), &query)
        .await
}

#[tauri::command]
pub async fn user_session_block(
    session: State<'_, AuthSession>,
    input: UserSessionActionInput,
) -> Result<UserSessionBlockResponse, ApiError> {
    let user_id = validate_id(&input.user_id)?;
    let session_id = validate_id(&input.session_id)?;
    let _data: Value = session
        .post(
            &format!("/api/v1/users/{user_id}/sessions/{session_id}/block/"),
            &serde_json::json!({}),
        )
        .await?;
    Ok(UserSessionBlockResponse { blocked: true })
}

#[tauri::command]
pub async fn user_session_unblock(
    session: State<'_, AuthSession>,
    input: UserSessionActionInput,
) -> Result<UserSessionUnblockResponse, ApiError> {
    let user_id = validate_id(&input.user_id)?;
    let session_id = validate_id(&input.session_id)?;
    let _data: Value = session
        .post(
            &format!("/api/v1/users/{user_id}/sessions/{session_id}/unblock/"),
            &serde_json::json!({}),
        )
        .await?;
    Ok(UserSessionUnblockResponse { unblocked: true })
}
