use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

use crate::api::{ApiError, UploadFile};
use crate::auth::AuthSession;

use super::common::validate_id;
use super::types::{UserDto, UserIdInput};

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

#[derive(Debug, Serialize)]
pub struct UserDeleteResponse {
    pub deleted: bool,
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
pub async fn user_delete(
    session: State<'_, AuthSession>,
    input: UserIdInput,
) -> Result<UserDeleteResponse, ApiError> {
    let id = validate_id(&input.id)?;
    let _data: Value = session.delete(&format!("/api/v1/users/{id}/")).await?;
    Ok(UserDeleteResponse { deleted: true })
}
