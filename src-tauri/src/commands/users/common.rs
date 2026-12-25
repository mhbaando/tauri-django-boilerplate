use crate::api::ApiError;

pub(super) fn validate_id(id: &str) -> Result<String, ApiError> {
    let id = id.trim();
    if id.is_empty() || id.contains('/') || id.contains('?') || id.contains('#') {
        return Err(ApiError::decode("Invalid user id."));
    }
    Ok(id.to_string())
}

pub(super) fn clean_option(value: Option<String>) -> Option<String> {
    value
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
}
