//! Layered merging of JSON config values.
//!
//! [`merge_values`] merges an `overlay` layer into a `base` accumulator:
//!
//! - when both sides are JSON objects, they merge key by key (recursively
//!   for nested objects);
//! - in every other case — scalars, arrays, `null`, or mismatched types —
//!   the overlay value *replaces* the base value wholesale.
//!
//! In particular the `allowlist` array is replaced by a later layer, never
//! concatenated with earlier layers: each layer states the full allowlist
//! it wants in effect, and the last layer to mention it wins outright.

use serde_json::Value;

/// Merge `overlay` into `base` in place (see module docs for semantics).
pub fn merge_values(base: &mut Value, overlay: Value) {
    match (base, overlay) {
        (Value::Object(base_map), Value::Object(overlay_map)) => {
            for (key, value) in overlay_map {
                match base_map.get_mut(&key) {
                    Some(existing) => merge_values(existing, value),
                    None => {
                        base_map.insert(key, value);
                    }
                }
            }
        }
        (slot, value) => *slot = value,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn objects_merge_key_by_key_with_overlay_winning() {
        let mut base = json!({"model": "a", "sandbox": true});
        merge_values(&mut base, json!({"model": "b"}));
        assert_eq!(base, json!({"model": "b", "sandbox": true}));
    }

    #[test]
    fn arrays_are_replaced_not_concatenated() {
        let mut base = json!({"allowlist": ["cargo", "git"]});
        merge_values(&mut base, json!({"allowlist": ["ls"]}));
        assert_eq!(base, json!({"allowlist": ["ls"]}));
    }

    #[test]
    fn nested_objects_merge_recursively() {
        let mut base = json!({"ui": {"theme": "dark", "font": 14}});
        merge_values(&mut base, json!({"ui": {"font": 16}}));
        assert_eq!(base, json!({"ui": {"theme": "dark", "font": 16}}));
    }

    #[test]
    fn mismatched_types_replace_the_base() {
        let mut base = json!({"sandbox": true});
        merge_values(&mut base, json!({"sandbox": "off"}));
        assert_eq!(base, json!({"sandbox": "off"}));
    }

    #[test]
    fn merging_into_null_takes_the_overlay() {
        let mut base = Value::Null;
        merge_values(&mut base, json!({"model": "a"}));
        assert_eq!(base, json!({"model": "a"}));
    }
}
