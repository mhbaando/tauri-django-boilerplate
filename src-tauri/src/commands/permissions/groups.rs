use serde::Serialize;
use serde_json::Value;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::common::clean_option;
use super::types::{
    PaginatedPermissionGroups, PermissionGroupCreateInput, PermissionGroupDeleteResponse,
    PermissionGroupDto, PermissionGroupIdInput, PermissionGroupUpdateInput,
    PermissionGroupsListInput,
};

#[derive(Debug, Serialize)]
struct PermissionGroupsListQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<u32>,
}

#[derive(Debug, Serialize)]
struct PermissionGroupNamePayload {
    name: String,
}

#[tauri::command]
pub async fn permission_groups_list(
    session: State<'_, AuthSession>,
    input: PermissionGroupsListInput,
) -> Result<PaginatedPermissionGroups, ApiError> {
    let query = PermissionGroupsListQuery {
        search: clean_option(input.search),
        page: input.page,
        page_size: input.page_size,
    };
    session
        .get_with_query("/api/v1/permissions/groups/", &query)
        .await
}

#[tauri::command]
pub async fn permission_group_create(
    session: State<'_, AuthSession>,
    input: PermissionGroupCreateInput,
) -> Result<PermissionGroupDto, ApiError> {
    let payload = PermissionGroupNamePayload {
        name: input.name.trim().to_string(),
    };
    session.post("/api/v1/permissions/groups/", &payload).await
}

#[tauri::command]
pub async fn permission_group_update(
    session: State<'_, AuthSession>,
    input: PermissionGroupUpdateInput,
) -> Result<PermissionGroupDto, ApiError> {
    let payload = PermissionGroupNamePayload {
        name: input.name.trim().to_string(),
    };
    session
        .patch(
            &format!("/api/v1/permissions/groups/{}/", input.id),
            &payload,
        )
        .await
}

#[tauri::command]
pub async fn permission_group_delete(
    session: State<'_, AuthSession>,
    input: PermissionGroupIdInput,
) -> Result<PermissionGroupDeleteResponse, ApiError> {
    let _data: Value = session
        .delete(&format!("/api/v1/permissions/groups/{}/", input.id))
        .await?;
    Ok(PermissionGroupDeleteResponse { deleted: true })
}
