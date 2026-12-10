//! Usage response parsing.
//!
//! ASSUMPTION (documented, unverified in-tree): no usage endpoint or
//! usage payload shape exists in this repo yet — the Plan & Usage
//! settings UI is static mock content. [`UsageSnapshot`] therefore
//! defines the minimal tolerant contract this wave commits to:
//! `used_tokens` (defaulting to `0` when absent) and `limit_tokens`
//! (absent stays `None` = unknown, never invented). Field spellings
//! accepted: snake_case `used_tokens`/`limit_tokens` and camelCase
//! `usedTokens`/`limitTokens`. Missing fields are tolerated;
//! present-but-wrong-typed fields, or a non-object payload, are loud
//! [`BackendError::MalformedUsage`] errors so garbage never renders
//! as a confident zero. When the real gateway shape lands, this
//! module is the one place to align.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::BackendError;

/// Token usage against an optional limit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct UsageSnapshot {
    /// Tokens used (`0` when the payload carried no used field).
    #[serde(default)]
    pub used_tokens: u64,
    /// Token limit, or `None` when unknown/absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit_tokens: Option<u64>,
}

fn malformed(detail: impl Into<String>) -> BackendError {
    BackendError::MalformedUsage {
        detail: detail.into(),
    }
}

fn token_field(json: &Value, snake: &str, camel: &str) -> Result<Option<u64>, BackendError> {
    let value = json.get(snake).or_else(|| json.get(camel));
    match value {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Number(number)) => number
            .as_u64()
            .or_else(|| {
                // Accept integral floats (e.g. `1200.0`) but never
                // silently truncate a fractional or negative count.
                let float = number.as_f64()?;
                if float >= 0.0 && float.fract() == 0.0 && float <= u64::MAX as f64 {
                    Some(float as u64)
                } else {
                    None
                }
            })
            .ok_or_else(|| malformed(format!("{snake} must be a non-negative integer")))
            .map(Some),
        Some(_) => Err(malformed(format!("{snake} must be a number"))),
    }
}

/// Parse a usage payload tolerantly (see module docs for the exact
/// tolerance/error split). An object missing `used_tokens` yields
/// `used_tokens: 0`; a missing limit yields `None`.
pub fn parse_usage_snapshot(json: &Value) -> Result<UsageSnapshot, BackendError> {
    if !json.is_object() {
        return Err(malformed("usage payload must be a JSON object"));
    }
    Ok(UsageSnapshot {
        used_tokens: token_field(json, "used_tokens", "usedTokens")?.unwrap_or(0),
        limit_tokens: token_field(json, "limit_tokens", "limitTokens")?,
    })
}

/// Parse a usage payload from JSON text.
pub fn parse_usage_snapshot_str(text: &str) -> Result<UsageSnapshot, BackendError> {
    let json: Value = serde_json::from_str(text).map_err(|error| BackendError::InvalidJson {
        detail: error.to_string(),
    })?;
    parse_usage_snapshot(&json)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_snake_case_and_camel_case_spellings() {
        assert_eq!(
            parse_usage_snapshot(&json!({"used_tokens": 1200, "limit_tokens": 10000})).unwrap(),
            UsageSnapshot {
                used_tokens: 1200,
                limit_tokens: Some(10000),
            }
        );
        assert_eq!(
            parse_usage_snapshot(&json!({"usedTokens": 5, "limitTokens": 9})).unwrap(),
            UsageSnapshot {
                used_tokens: 5,
                limit_tokens: Some(9),
            }
        );
    }

    #[test]
    fn missing_fields_are_tolerated_as_zero_and_unknown() {
        assert_eq!(
            parse_usage_snapshot(&json!({})).unwrap(),
            UsageSnapshot {
                used_tokens: 0,
                limit_tokens: None,
            }
        );
        assert_eq!(
            parse_usage_snapshot(&json!({"used_tokens": 42})).unwrap(),
            UsageSnapshot {
                used_tokens: 42,
                limit_tokens: None,
            }
        );
        assert_eq!(
            parse_usage_snapshot(&json!({"limit_tokens": null, "used_tokens": null})).unwrap(),
            UsageSnapshot {
                used_tokens: 0,
                limit_tokens: None,
            }
        );
    }

    #[test]
    fn wrong_shapes_are_loud_errors_not_confident_zeros() {
        for json in [
            json!([]),
            json!("nope"),
            json!({"used_tokens": "many"}),
            json!({"used_tokens": -1}),
            json!({"limit_tokens": 1.5}),
            json!({"used_tokens": true}),
        ] {
            assert!(matches!(
                parse_usage_snapshot(&json),
                Err(BackendError::MalformedUsage { .. })
            ));
        }
        // Integral floats are accepted exactly.
        assert_eq!(
            parse_usage_snapshot(&json!({"used_tokens": 1200.0}))
                .unwrap()
                .used_tokens,
            1200
        );
    }

    #[test]
    fn text_parsing_and_invalid_json() {
        assert_eq!(
            parse_usage_snapshot_str(r#"{"used_tokens": 3, "limit_tokens": 10}"#).unwrap(),
            UsageSnapshot {
                used_tokens: 3,
                limit_tokens: Some(10),
            }
        );
        assert!(matches!(
            parse_usage_snapshot_str("{nope"),
            Err(BackendError::InvalidJson { .. })
        ));
    }
}
