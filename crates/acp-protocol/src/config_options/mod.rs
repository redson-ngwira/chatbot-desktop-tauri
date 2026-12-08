//! User-configurable session options.

use serde::{Deserialize, Serialize};

/// A named option with a current value chosen from a set of values.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConfigOption {
    /// Option identifier.
    pub id: String,
    /// Human-readable option name.
    pub name: String,
    /// Currently selected value.
    pub value: String,
    /// All selectable values.
    pub options: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_option_roundtrip() {
        let option = ConfigOption {
            id: "mode".to_string(),
            name: "Mode".to_string(),
            value: "chat".to_string(),
            options: vec!["chat".to_string(), "work".to_string(), "code".to_string()],
        };
        let back: ConfigOption =
            serde_json::from_str(&serde_json::to_string(&option).expect("serialize"))
                .expect("deserialize");
        assert_eq!(back, option);
    }
}
