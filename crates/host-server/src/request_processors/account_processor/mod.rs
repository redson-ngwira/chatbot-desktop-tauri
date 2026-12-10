//! account_processor — the `ping` (host identity) request.
//!
//! `ping` answers the deployment name and version of this host
//! server. It is the only account-surface method wired today; other
//! account methods are reserved with the other processors below.

use serde_json::{Value, json};

/// Deployment name reported by `ping`.
pub const HOST_NAME: &str = "redchats-host";
/// Deployment version reported by `ping`.
pub const HOST_VERSION: &str = "0.1.0";

/// The `ping` result payload: `{"name": ..., "version": ...}`.
pub fn ping_result() -> Value {
    json!({"name": HOST_NAME, "version": HOST_VERSION})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ping_result_names_the_host() {
        assert_eq!(
            ping_result(),
            json!({"name": "redchats-host", "version": "0.1.0"})
        );
    }
}
