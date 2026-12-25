use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::Deserialize;

#[derive(Deserialize)]
struct JwtClaims {
    exp: Option<u64>,
}

fn token_expiry(token: &str) -> Option<u64> {
    let payload = token.split('.').nth(1)?;
    let decoded = URL_SAFE_NO_PAD.decode(payload).ok()?;
    let claims: JwtClaims = serde_json::from_slice(&decoded).ok()?;
    claims.exp
}

/// True when the access token is expired or expires within the safety window.
/// The backend remains the authority; malformed tokens simply fall through to
/// the normal request/refresh-on-auth-error path.
pub fn needs_refresh(token: &str, skew_seconds: u64) -> bool {
    let Some(expires_at) = token_expiry(token) else {
        return false;
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    expires_at <= now.saturating_add(skew_seconds)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn token_with_exp(exp: u64) -> String {
        let header = URL_SAFE_NO_PAD.encode(r#"{"alg":"HS256","typ":"JWT"}"#);
        let payload = URL_SAFE_NO_PAD.encode(format!(r#"{{"exp":{exp}}}"#));
        format!("{header}.{payload}.signature")
    }

    #[test]
    fn detects_expired_and_expiring_tokens() {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock after epoch")
            .as_secs();
        assert!(needs_refresh(&token_with_exp(now - 10), 30));
        assert!(needs_refresh(&token_with_exp(now + 10), 30));
        assert!(!needs_refresh(&token_with_exp(now + 300), 30));
    }

    #[test]
    fn malformed_tokens_do_not_trigger_client_side_refresh() {
        assert!(!needs_refresh("not-a-jwt", 30));
    }
}
