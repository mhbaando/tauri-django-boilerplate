use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;
use crate::commands::users::PaginatedUsers;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PermissionGroupDto {
    pub id: u64,
    pub name: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub user_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PermissionDto {
    pub id: u64,
    pub name: String,
    pub codename: String,
    pub app_label: String,
    pub model: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PaginatedPermissionGroups {
    pub count: u64,
    pub results: Vec<PermissionGroupDto>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PaginatedPermissions {
    pub count: u64,
    pub results: Vec<PermissionDto>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupsListInput {
    #[serde(default)]
    pub search: Option<String>,
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
}

#[derive(Debug, Serialize)]
struct PermissionGroupsListQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupCreateInput {
    pub name: String,
}

#[derive(Debug, Serialize)]
struct PermissionGroupNamePayload {
    name: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupUpdateInput {
    pub id: u64,
    pub name: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupIdInput {
    pub id: u64,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupSetPermissionsInput {
    pub id: u64,
    pub permissions: Vec<String>,
}

#[derive(Debug, Serialize)]
struct PermissionGroupPermissionsPayload {
    permissions: Vec<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupMembersInput {
    pub id: u64,
    #[serde(default)]
    pub search: Option<String>,
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
}

#[derive(Debug, Serialize)]
struct PermissionGroupMembersQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupUserInput {
    pub id: u64,
    pub user_id: String,
}

#[derive(Debug, Serialize)]
struct PermissionGroupAddUserPayload {
    user_id: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionCatalogInput {
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
    #[serde(default)]
    pub app_label: Option<String>,
    #[serde(default)]
    pub search: Option<String>,
}

#[derive(Debug, Serialize)]
struct PermissionCatalogQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    app_label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct PermissionGroupDeleteResponse {
    pub deleted: bool,
}

fn clean_option(value: Option<String>) -> Option<String> {
    value
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
}

fn validate_user_id(user_id: &str) -> Result<String, ApiError> {
    let value = user_id.trim();
    if value.is_empty() || value.contains('/') || value.contains('?') || value.contains('#') {
        return Err(ApiError::decode("Invalid user id."));
    }
    Ok(value.to_string())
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

#[tauri::command]
pub async fn permission_group_set_permissions(
    session: State<'_, AuthSession>,
    input: PermissionGroupSetPermissionsInput,
) -> Result<PermissionGroupDto, ApiError> {
    let payload = PermissionGroupPermissionsPayload {
        permissions: input.permissions,
    };
    session
        .put(
            &format!("/api/v1/permissions/groups/{}/permissions/", input.id),
            &payload,
        )
        .await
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

#[tauri::command]
pub async fn permission_catalog_list(
    session: State<'_, AuthSession>,
    input: PermissionCatalogInput,
) -> Result<PaginatedPermissions, ApiError> {
    let query = PermissionCatalogQuery {
        page: input.page,
        page_size: input.page_size,
        app_label: clean_option(input.app_label),
        search: clean_option(input.search),
    };
    session
        .get_with_query("/api/v1/permissions/catalog/", &query)
        .await
}
