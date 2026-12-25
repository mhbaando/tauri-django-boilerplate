use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

use crate::api::{ApiError, UploadFile};
use crate::auth::AuthSession;
use crate::commands::blocklist::{BlockEntryDto, PaginatedBlockEntries};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserDto {
    pub id: String,
    pub email: String,
    #[serde(default)]
    pub first_name: String,
    #[serde(default)]
    pub last_name: String,
    #[serde(default)]
    pub full_name: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub photo: Option<String>,
    #[serde(default)]
    pub is_active: bool,
    #[serde(default)]
    pub is_staff: bool,
    pub created_at: String,
    pub updated_at: String,
}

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

#[derive(Debug, Serialize, Deserialize)]
pub struct PaginatedUsers {
    pub count: u64,
    pub results: Vec<UserDto>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct UserIdInput {
    pub id: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct UserCreateInput {
    pub email: String,
    pub password: String,
    #[serde(default)]
    pub first_name: String,
    #[serde(default)]
    pub last_name: String,
    #[serde(default)]
    pub phone: String,
}

#[derive(Debug, Serialize)]
struct UserCreatePayload {
    email: String,
    password: String,
    first_name: String,
    last_name: String,
    phone: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct UserUpdateInput {
    pub id: String,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub first_name: Option<String>,
    #[serde(default)]
    pub last_name: Option<String>,
    #[serde(default)]
    pub phone: Option<String>,
    #[serde(default)]
    pub photo_base64: Option<String>,
    #[serde(default)]
    pub photo_name: Option<String>,
    #[serde(default)]
    pub photo_type: Option<String>,
}

#[derive(Debug, Serialize)]
struct UserUpdatePayload {
    #[serde(skip_serializing_if = "Option::is_none")]
    email: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    first_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    last_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    phone: Option<String>,
}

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
pub struct UserDeleteResponse {
    pub deleted: bool,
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

fn validate_id(id: &str) -> Result<String, ApiError> {
    let id = id.trim();
    if id.is_empty() || id.contains('/') || id.contains('?') || id.contains('#') {
        return Err(ApiError::decode("Invalid user id."));
    }
    Ok(id.to_string())
}

fn clean_option(value: Option<String>) -> Option<String> {
    value
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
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

#[tauri::command]
pub async fn user_create(
    session: State<'_, AuthSession>,
    input: UserCreateInput,
) -> Result<UserDto, ApiError> {
    let payload = UserCreatePayload {
        email: input.email,
        password: input.password,
        first_name: input.first_name,
        last_name: input.last_name,
        phone: input.phone,
    };
    session.post("/api/v1/users/", &payload).await
}

#[tauri::command]
pub async fn user_update(
    session: State<'_, AuthSession>,
    input: UserUpdateInput,
) -> Result<UserDto, ApiError> {
    let id = validate_id(&input.id)?;
    let path = format!("/api/v1/users/{id}/");
    let photo_base64 = input
        .photo_base64
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());

    if let Some(encoded) = photo_base64 {
        let bytes = STANDARD
            .decode(encoded)
            .map_err(|_| ApiError::decode("Invalid photo data."))?;
        if bytes.is_empty() {
            return Err(ApiError::decode("Photo file is empty."));
        }
        let file_name = input
            .photo_name
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| "avatar.png".to_string());
        let mut file = UploadFile::new("photo", file_name, bytes);
        if let Some(content_type) = input.photo_type.filter(|value| !value.trim().is_empty()) {
            file = file.with_content_type(content_type);
        }

        let mut fields: Vec<(String, String)> = Vec::new();
        if let Some(value) = input.email {
            fields.push(("email".to_string(), value.trim().to_string()));
        }
        if let Some(value) = input.first_name {
            fields.push(("first_name".to_string(), value.trim().to_string()));
        }
        if let Some(value) = input.last_name {
            fields.push(("last_name".to_string(), value.trim().to_string()));
        }
        if let Some(value) = input.phone {
            fields.push(("phone".to_string(), value.trim().to_string()));
        }
        let borrow_fields: Vec<(&str, &str)> = fields
            .iter()
            .map(|(name, value)| (name.as_str(), value.as_str()))
            .collect();

        return session
            .patch_multipart(&path, &borrow_fields, vec![file])
            .await;
    }

    let payload = UserUpdatePayload {
        email: input.email.map(|value| value.trim().to_string()),
        first_name: input.first_name.map(|value| value.trim().to_string()),
        last_name: input.last_name.map(|value| value.trim().to_string()),
        phone: input.phone.map(|value| value.trim().to_string()),
    };
    session.patch(&path, &payload).await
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

#[tauri::command]
pub async fn user_delete(
    session: State<'_, AuthSession>,
    input: UserIdInput,
) -> Result<UserDeleteResponse, ApiError> {
    let id = validate_id(&input.id)?;
    let _data: Value = session.delete(&format!("/api/v1/users/{id}/")).await?;
    Ok(UserDeleteResponse { deleted: true })
}

#[derive(Debug, Deserialize, Serialize)]
pub struct UserChangePasswordInput {
    pub id: String,
    pub old_password: String,
    pub new_password: String,
    pub confirm_password: String,
}

#[derive(Debug, Serialize)]
pub struct UserPasswordChangeResponse {
    pub changed: bool,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct UserPasswordResetResponse {
    pub reset: bool,
    pub channel: String,
}

#[derive(Debug, Serialize)]
struct ChangePasswordPayload {
    old_password: String,
    new_password: String,
    confirm_password: String,
}

#[tauri::command]
pub async fn user_change_password(
    session: State<'_, AuthSession>,
    input: UserChangePasswordInput,
) -> Result<UserPasswordChangeResponse, ApiError> {
    let id = validate_id(&input.id)?;
    let payload = ChangePasswordPayload {
        old_password: input.old_password,
        new_password: input.new_password,
        confirm_password: input.confirm_password,
    };
    session
        .post::<Value, _>(&format!("/api/v1/users/{id}/change-password/"), &payload)
        .await?;
    Ok(UserPasswordChangeResponse { changed: true })
}

#[tauri::command]
pub async fn user_reset_password(
    session: State<'_, AuthSession>,
    input: UserIdInput,
) -> Result<UserPasswordResetResponse, ApiError> {
    let id = validate_id(&input.id)?;
    session
        .post(
            &format!("/api/v1/users/{id}/reset-password/"),
            &serde_json::json!({}),
        )
        .await
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserSessionDto {
    pub id: String,
    pub device_id: String,
    #[serde(default)]
    pub device_name: String,
    #[serde(default)]
    pub platform: String,
    #[serde(default)]
    pub os: String,
    #[serde(default)]
    pub os_version: String,
    #[serde(default)]
    pub app_version: String,
    #[serde(default)]
    pub mac_address: String,
    #[serde(default)]
    pub last_ip: Option<String>,
    #[serde(default)]
    pub last_used_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub is_current: bool,
    #[serde(default)]
    pub is_blocked: bool,
    #[serde(default)]
    pub is_active: bool,
    #[serde(default)]
    pub is_deleted: bool,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub block_id: Option<String>,
    #[serde(default)]
    pub block_reason: String,
    #[serde(default)]
    pub block_expires_at: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct UserSessionsListInput {
    pub id: String,
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub search: Option<String>,
}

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

#[derive(Debug, Serialize, Deserialize)]
pub struct PaginatedUserSessions {
    pub count: u64,
    pub results: Vec<UserSessionDto>,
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
