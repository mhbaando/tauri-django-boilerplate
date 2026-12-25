use serde::Serialize;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;
use crate::commands::users::types::PaginatedUsers;

use super::common::{clean_option, validate_user_id};
use super::types::{PermissionGroupDto, PermissionGroupMembersInput, PermissionGroupUserInput};

#[derive(Debug, Serialize)]
struct PermissionGroupMembersQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<u32>,
}

#[derive(Debug, Serialize)]
struct PermissionGroupAddUserPayload {
    user_id: String,
}

#[tauri::command]
pub async fn permission_group_members(
    session: State<'_, AuthSession>,
    input: PermissionGroupMembersInput,
) -> Result<PaginatedUsers, ApiError> {
    let query = PermissionGroupMembersQuery {
        search: clean_option(input.search),
        page: input.page,
        page_size: input.page_size,
    };
    session
        .get_with_query(
            &format!("/api/v1/permissions/groups/{}/members/", input.id),
            &query,
        )
        .await
}

#[tauri::command]
pub async fn permission_group_add_user(
    session: State<'_, AuthSession>,
    input: PermissionGroupUserInput,
) -> Result<PermissionGroupDto, ApiError> {
    let user_id = validate_user_id(&input.user_id)?;
    let payload = PermissionGroupAddUserPayload { user_id };
    session
        .post(
            &format!("/api/v1/permissions/groups/{}/users/", input.id),
            &payload,
        )
        .await
}

#[tauri::command]
pub async fn permission_group_remove_user(
    session: State<'_, AuthSession>,
    input: PermissionGroupUserInput,
) -> Result<PermissionGroupDto, ApiError> {
    let user_id = validate_user_id(&input.user_id)?;
    session
        .delete(&format!(
            "/api/v1/permissions/groups/{}/users/{user_id}/",
            input.id
        ))
        .await
}
