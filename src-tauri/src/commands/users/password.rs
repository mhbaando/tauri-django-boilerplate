use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::common::validate_id;
use super::types::UserIdInput;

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
