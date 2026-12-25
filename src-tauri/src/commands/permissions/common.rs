use crate::api::ApiError;

pub(super) fn clean_option(value: Option<String>) -> Option<String> {
    value
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
}

pub(super) fn validate_user_id(user_id: &str) -> Result<String, ApiError> {
    let value = user_id.trim();
    if value.is_empty() || value.contains('/') || value.contains('?') || value.contains('#') {
        return Err(ApiError::decode("Invalid user id."));
    }
    Ok(value.to_string())
}
