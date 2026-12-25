use serde::Serialize;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::common::clean_option;
use super::types::{PaginatedPermissions, PermissionCatalogInput};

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
