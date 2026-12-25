use serde::{Deserialize, Serialize};
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::common::{clean_option, validate_id};
use super::types::{PaginatedUsers, UserDto, UserIdInput};

#[derive(Debug, Deserialize, Serialize)]
pub struct UsersListInput {
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
    #[serde(default)]
    pub search: Option<String>,
    #[serde(default)]
    pub is_active: Option<String>,
    #[serde(default)]
    pub is_staff: Option<String>,
}

#[derive(Debug, Serialize)]
struct UsersListQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page_size: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    is_active: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    is_staff: Option<String>,
}

#[tauri::command]
pub async fn users_list(
    session: State<'_, AuthSession>,
    input: UsersListInput,
) -> Result<PaginatedUsers, ApiError> {
    let query = UsersListQuery {
        page: input.page,
        page_size: input.page_size,
        search: clean_option(input.search),
        is_active: clean_option(input.is_active),
        is_staff: clean_option(input.is_staff),
    };
    session.get_with_query("/api/v1/users/", &query).await
}

#[tauri::command]
pub async fn user_get(
    session: State<'_, AuthSession>,
    input: UserIdInput,
) -> Result<UserDto, ApiError> {
    let id = validate_id(&input.id)?;
    session.get(&format!("/api/v1/users/{id}/")).await
}
