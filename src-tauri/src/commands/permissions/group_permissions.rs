use serde::Serialize;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::types::{PermissionGroupDto, PermissionGroupSetPermissionsInput};

#[derive(Debug, Serialize)]
struct PermissionGroupPermissionsPayload {
    permissions: Vec<String>,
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
