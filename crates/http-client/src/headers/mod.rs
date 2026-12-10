//! A minimal insertion-ordered HTTP header collection with sanitisation.
//!
//! Headers are stored as `Vec<(String, String)>` in insertion order —
//! [`Headers::to_vec`] preserves that order exactly (no sorting), so
//! callers control wire order. Duplicate names are allowed via
//! [`Headers::add`]; [`Headers::set`] replaces case-insensitively.
//!
//! Sanitisation: CR or LF in a name *or* a value is rejected with a
//! typed [`HeaderError`] (header-splitting guard). Names additionally
//! reject empty strings, `:`, whitespace and control/non-ASCII-graphic
//! characters, since those cannot appear in a valid field name. Values
//! are otherwise stored verbatim (no trimming).

use std::fmt;

/// Why a header name/value pair was rejected.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HeaderError {
    /// The header name was empty.
    EmptyName,
    /// The header name contained CR/LF or other invalid characters
    /// (`:`, whitespace, controls, non-ASCII). Carries the name.
    InvalidName(String),
    /// The header value contained CR or LF. Carries the value.
    InvalidValue(String),
}

impl fmt::Display for HeaderError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::EmptyName => write!(f, "header name is empty"),
            Self::InvalidName(name) => write!(f, "invalid header name {name:?}"),
            Self::InvalidValue(value) => {
                write!(f, "invalid header value {value:?} (contains CR/LF)")
            }
        }
    }
}

impl std::error::Error for HeaderError {}

fn validate_name(name: &str) -> Result<(), HeaderError> {
    if name.is_empty() {
        return Err(HeaderError::EmptyName);
    }
    if name.bytes().any(|b| !b.is_ascii_graphic() || b == b':') {
        return Err(HeaderError::InvalidName(name.to_owned()));
    }
    Ok(())
}

fn validate_value(value: &str) -> Result<(), HeaderError> {
    if value.bytes().any(|b| b == b'\r' || b == b'\n') {
        return Err(HeaderError::InvalidValue(value.to_owned()));
    }
    Ok(())
}

fn validate(name: &str, value: &str) -> Result<(), HeaderError> {
    validate_name(name)?;
    validate_value(value)
}

/// An insertion-ordered collection of HTTP headers.
///
/// Construct with [`Headers::new`] (or [`Headers::from_pairs`] for a
/// validated conversion), then [`Headers::set`] / [`Headers::add`].
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Headers {
    entries: Vec<(String, String)>,
}

impl Headers {
    /// An empty header collection.
    pub fn new() -> Self {
        Self {
            entries: Vec::new(),
        }
    }

    /// Build from pairs, validating every name/value. On error no
    /// collection is produced.
    pub fn from_pairs(pairs: Vec<(String, String)>) -> Result<Self, HeaderError> {
        let mut headers = Self::new();
        for (name, value) in pairs {
            headers.add(&name, &value)?;
        }
        Ok(headers)
    }

    /// Set `name` to `value`, replacing any existing entries of the
    /// same name case-insensitively. A replacement keeps the position
    /// of the first existing entry (its name casing is updated to the
    /// new spelling) and drops later duplicates; a new name is appended.
    pub fn set(&mut self, name: &str, value: &str) -> Result<(), HeaderError> {
        validate(name, value)?;
        if let Some(first) = self
            .entries
            .iter()
            .position(|(n, _)| n.eq_ignore_ascii_case(name))
        {
            self.entries[first].0 = name.to_owned();
            self.entries[first].1 = value.to_owned();
            // Drop later duplicates of the same name, from the back.
            let mut i = self.entries.len();
            while i > first + 1 {
                i -= 1;
                if self.entries[i].0.eq_ignore_ascii_case(name) {
                    self.entries.remove(i);
                }
            }
        } else {
            self.entries.push((name.to_owned(), value.to_owned()));
        }
        Ok(())
    }

    /// Append `name: value`, keeping any existing entries of the same
    /// name (duplicates are preserved in order).
    pub fn add(&mut self, name: &str, value: &str) -> Result<(), HeaderError> {
        validate(name, value)?;
        self.entries.push((name.to_owned(), value.to_owned()));
        Ok(())
    }

    /// First value for `name` (case-insensitive), if any.
    pub fn get(&self, name: &str) -> Option<&str> {
        self.entries
            .iter()
            .find(|(n, _)| n.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }

    /// Whether any entry matches `name` case-insensitively.
    pub fn contains(&self, name: &str) -> bool {
        self.get(name).is_some()
    }

    /// All entries, cloned, in insertion order (never sorted).
    pub fn to_vec(&self) -> Vec<(String, String)> {
        self.entries.clone()
    }

    /// All entries by reference, in insertion order.
    pub fn as_slice(&self) -> &[(String, String)] {
        &self.entries
    }

    /// Number of entries (duplicates included).
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    /// Whether there are no entries.
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn set_replaces_case_insensitively_once() {
        let mut h = Headers::new();
        h.set("Content-Type", "text/plain").unwrap();
        h.set("content-type", "application/json").unwrap();
        assert_eq!(h.len(), 1);
        assert_eq!(h.get("CONTENT-TYPE"), Some("application/json"));
        assert_eq!(
            h.to_vec(),
            vec![("content-type".to_string(), "application/json".to_string())]
        );
    }

    #[test]
    fn set_keeps_first_position_and_drops_later_duplicates() {
        let mut h = Headers::new();
        h.add("X-One", "1").unwrap();
        h.add("X-Two", "2").unwrap();
        h.add("x-one", "dup").unwrap();
        h.set("X-ONE", "replaced").unwrap();
        assert_eq!(
            h.to_vec(),
            vec![
                ("X-ONE".to_string(), "replaced".to_string()),
                ("X-Two".to_string(), "2".to_string()),
            ]
        );
    }

    #[test]
    fn add_preserves_duplicates_and_get_returns_first() {
        let mut h = Headers::new();
        h.add("Accept", "text/html").unwrap();
        h.add("accept", "application/json").unwrap();
        assert_eq!(h.len(), 2);
        assert_eq!(h.get("ACCEPT"), Some("text/html"));
        assert!(h.contains("Accept"));
        assert_eq!(h.get("Missing"), None);
    }

    #[test]
    fn to_vec_preserves_insertion_order_not_sorted() {
        let mut h = Headers::new();
        h.add("Z-Last", "z").unwrap();
        h.add("A-First", "a").unwrap();
        h.add("M-Mid", "m").unwrap();
        let names: Vec<String> = h.to_vec().into_iter().map(|(n, _)| n).collect();
        assert_eq!(names, vec!["Z-Last", "A-First", "M-Mid"]);
        assert_eq!(h.as_slice().len(), 3);
    }

    #[test]
    fn rejects_crlf_in_name_and_value() {
        let mut h = Headers::new();
        assert_eq!(
            h.set("X-Bad\r\nInjected: 1", "v"),
            Err(HeaderError::InvalidName("X-Bad\r\nInjected: 1".to_string()))
        );
        assert_eq!(
            h.add("X-Ok", "v\r\nInjected: 1"),
            Err(HeaderError::InvalidValue("v\r\nInjected: 1".to_string()))
        );
        assert_eq!(
            h.add("X-Ok", "v\n"),
            Err(HeaderError::InvalidValue("v\n".to_string()))
        );
        assert!(h.is_empty(), "rejected pairs must not be stored");
    }

    #[test]
    fn rejects_empty_and_malformed_names() {
        let mut h = Headers::new();
        assert_eq!(h.add("", "v"), Err(HeaderError::EmptyName));
        assert!(matches!(
            h.add("X Bad", "v"),
            Err(HeaderError::InvalidName(_))
        ));
        assert!(matches!(
            h.add("X:Bad", "v"),
            Err(HeaderError::InvalidName(_))
        ));
        assert!(h.is_empty());
    }

    #[test]
    fn from_pairs_validates_all() {
        let ok = Headers::from_pairs(vec![
            ("A".to_string(), "1".to_string()),
            ("B".to_string(), "2".to_string()),
        ])
        .unwrap();
        assert_eq!(ok.len(), 2);

        let bad = Headers::from_pairs(vec![
            ("A".to_string(), "1".to_string()),
            ("B".to_string(), "v\r".to_string()),
        ]);
        assert!(matches!(bad, Err(HeaderError::InvalidValue(_))));
    }
}
