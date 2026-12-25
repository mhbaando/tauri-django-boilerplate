use crate::api::ApiError;

pub(super) fn validate_entry_id(id: &str) -> Result<String, ApiError> {
    let id = id.trim();
    if id.is_empty() || id.contains('/') || id.contains('?') || id.contains('#') {
        return Err(ApiError::decode("Invalid block entry id."));
    }
    Ok(id.to_string())
}
