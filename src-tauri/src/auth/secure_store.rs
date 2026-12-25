use keyring::Entry;
use serde::{Deserialize, Serialize};

use crate::api::ApiError;

const KEYRING_SERVICE: &str = "com.boilerplate.desktop";
const KEYRING_ACCOUNT_PREFIX: &str = "auth-session:";

/// Session tokens are stored in the OS credential store (macOS Keychain,
/// Windows Credential Manager, Linux Secret Service), never in frontend storage.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct StoredTokens {
    pub device_id: String,
    pub access: String,
    pub refresh: String,
}

pub struct SecureTokenStore {
    service: String,
}

impl Default for SecureTokenStore {
    fn default() -> Self {
        Self::new()
    }
}

impl SecureTokenStore {
    pub fn new() -> Self {
        Self {
            service: KEYRING_SERVICE.to_string(),
        }
    }

    fn entry(&self, device_id: &str) -> Result<Entry, ApiError> {
        let device_id = device_id.trim();
        if device_id.is_empty() {
            return Err(ApiError::unauthorized("Device identity is not registered."));
        }
        let account = format!("{KEYRING_ACCOUNT_PREFIX}{device_id}");
        Entry::new(&self.service, &account).map_err(|error| {
            ApiError::storage(format!("Secure credential storage unavailable: {error}"))
        })
    }

    pub fn save(&self, tokens: &StoredTokens) -> Result<(), ApiError> {
        let entry = self.entry(&tokens.device_id)?;
        let payload = serde_json::to_string(tokens).map_err(|error| {
            ApiError::storage(format!("Could not encode secure session: {error}"))
        })?;
        entry
            .set_password(&payload)
            .map_err(|error| ApiError::storage(format!("Could not save secure session: {error}")))
    }

    pub fn load(&self, device_id: &str) -> Result<Option<StoredTokens>, ApiError> {
        let entry = self.entry(device_id)?;
        match entry.get_password() {
            Ok(payload) => {
                let tokens: StoredTokens = serde_json::from_str(&payload)
                    .map_err(|_| ApiError::storage("Stored secure session is corrupted."))?;
                if tokens.device_id != device_id.trim() {
                    return Err(ApiError::storage(
                        "Stored secure session belongs to a different device.",
                    ));
                }
                Ok(Some(tokens))
            }
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(ApiError::storage(format!(
                "Could not read secure session: {error}"
            ))),
        }
    }

    pub fn clear(&self, device_id: &str) -> Result<(), ApiError> {
        let entry = self.entry(device_id)?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(ApiError::storage(format!(
                "Could not clear secure session: {error}"
            ))),
        }
    }
}
