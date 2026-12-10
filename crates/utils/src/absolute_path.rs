//! A path that is guaranteed to be absolute and lexically normalized.
//!
//! This is a small local counterpart to the reference `AbsolutePathBuf`:
//! construction requires an absolute path (relative paths are rejected rather
//! than resolved against a base or the current directory), `.` and `..`
//! components are normalized lexically, and no schema/TypeScript bindings or
//! home-directory expansion are provided.

use serde::Deserialize;
use serde::Deserializer;
use serde::Serialize;
use serde::Serializer;
use serde::de;
use std::borrow::Cow;
use std::fmt;
use std::hash::Hash;
use std::ops::Deref;
use std::path::Component;
use std::path::Display;
use std::path::Path;
use std::path::PathBuf;

/// A path guaranteed to be absolute and normalized.
///
/// It is not guaranteed to be canonicalized or to exist on the filesystem.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct AbsolutePathBuf(PathBuf);

impl AbsolutePathBuf {
    fn from_path(path: &Path) -> Result<Self, std::io::Error> {
        if !path.is_absolute() {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                format!("path is not absolute: {}", path.display()),
            ));
        }
        Ok(Self(normalize_path(path)))
    }

    /// Return the path as a plain `&Path`.
    pub fn as_path(&self) -> &Path {
        &self.0
    }

    /// Return the path as a string slice.
    ///
    /// # Panics
    ///
    /// Panics if the path is not valid UTF-8. Paths built from `String` or
    /// `&str` are always valid UTF-8; only a `PathBuf` built from non-UTF-8
    /// bytes can trigger this.
    pub fn as_str(&self) -> &str {
        #[expect(clippy::expect_used)]
        self.0
            .to_str()
            .expect("absolute path should be valid UTF-8")
    }

    /// Return a display representation of the path.
    pub fn display(&self) -> Display<'_> {
        self.0.display()
    }

    /// Consume the value and return the inner `PathBuf`.
    pub fn into_path_buf(self) -> PathBuf {
        self.0
    }

    /// Return a clone of the inner `PathBuf`.
    pub fn to_path_buf(&self) -> PathBuf {
        self.0.clone()
    }

    /// Return a lossy string representation of the path.
    pub fn to_string_lossy(&self) -> Cow<'_, str> {
        self.0.to_string_lossy()
    }

    /// Return the parent path, which is itself absolute.
    pub fn parent(&self) -> Option<Self> {
        self.0.parent().map(|parent| Self(parent.to_path_buf()))
    }
}

fn normalize_path(path: &Path) -> PathBuf {
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                normalized.pop();
            }
            Component::Prefix(_) | Component::RootDir | Component::Normal(_) => {
                normalized.push(component.as_os_str());
            }
        }
    }
    if normalized.as_os_str().is_empty() {
        PathBuf::from("/")
    } else {
        normalized
    }
}

impl AsRef<Path> for AbsolutePathBuf {
    fn as_ref(&self) -> &Path {
        &self.0
    }
}

impl Deref for AbsolutePathBuf {
    type Target = Path;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl From<AbsolutePathBuf> for PathBuf {
    fn from(path: AbsolutePathBuf) -> Self {
        path.into_path_buf()
    }
}

impl fmt::Display for AbsolutePathBuf {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.display().fmt(formatter)
    }
}

impl TryFrom<String> for AbsolutePathBuf {
    type Error = std::io::Error;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::from_path(Path::new(&value))
    }
}

impl TryFrom<&str> for AbsolutePathBuf {
    type Error = std::io::Error;

    fn try_from(value: &str) -> Result<Self, Self::Error> {
        Self::from_path(Path::new(value))
    }
}

impl TryFrom<PathBuf> for AbsolutePathBuf {
    type Error = std::io::Error;

    fn try_from(value: PathBuf) -> Result<Self, Self::Error> {
        Self::from_path(&value)
    }
}

impl TryFrom<&Path> for AbsolutePathBuf {
    type Error = std::io::Error;

    fn try_from(value: &Path) -> Result<Self, Self::Error> {
        Self::from_path(value)
    }
}

impl Serialize for AbsolutePathBuf {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        let value = self
            .0
            .to_str()
            .ok_or_else(|| serde::ser::Error::custom("absolute path is not valid UTF-8"))?;
        serializer.serialize_str(value)
    }
}

impl<'de> Deserialize<'de> for AbsolutePathBuf {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        Self::try_from(value).map_err(de::Error::custom)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn try_from_string_accepts_absolute_path() {
        let path = AbsolutePathBuf::try_from("/usr/bin/git".to_string()).expect("absolute");
        assert_eq!(path.as_str(), "/usr/bin/git");
        assert_eq!(path.as_path(), Path::new("/usr/bin/git"));
        assert_eq!(path.to_string(), "/usr/bin/git");
        assert_eq!(format!("{}", path.display()), "/usr/bin/git");
    }

    #[test]
    fn try_from_str_and_path_buf_match() {
        let from_str = AbsolutePathBuf::try_from("/usr/bin/git").expect("absolute");
        let from_buf = AbsolutePathBuf::try_from(PathBuf::from("/usr/bin/git")).expect("absolute");
        assert_eq!(from_str, from_buf);
    }

    #[test]
    fn try_from_rejects_relative_paths() {
        for raw in ["", "git", "relative/path", "./git", "../git"] {
            let err = AbsolutePathBuf::try_from(raw).expect_err("relative path should fail");
            assert_eq!(err.kind(), std::io::ErrorKind::InvalidInput);
        }
        assert!(AbsolutePathBuf::try_from("git".to_string()).is_err());
        assert!(AbsolutePathBuf::try_from(PathBuf::from("git")).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn dot_components_are_normalized() {
        let path = AbsolutePathBuf::try_from("/tmp/redchats/../redchats-home/./plugins")
            .expect("absolute");
        assert_eq!(path.as_path(), Path::new("/tmp/redchats-home/plugins"));
    }

    #[test]
    fn deref_exposes_path_methods() {
        let path = AbsolutePathBuf::try_from("/usr/bin/git").expect("absolute");
        assert_eq!(path.file_name().and_then(|name| name.to_str()), Some("git"));
        assert_eq!(
            path.parent().map(|parent| parent.to_string()),
            Some("/usr/bin".to_string())
        );
    }

    #[test]
    fn ordering_and_hash_follow_the_path() {
        let a = AbsolutePathBuf::try_from("/usr/bin/git").expect("absolute");
        let b = AbsolutePathBuf::try_from("/usr/bin/git").expect("absolute");
        let c = AbsolutePathBuf::try_from("/usr/bin/rg").expect("absolute");
        assert_eq!(a, b);
        assert!(a < c);
        let mut set = std::collections::HashSet::new();
        set.insert(a.clone());
        assert!(set.contains(&b));
        assert!(!set.contains(&c));
    }

    #[test]
    fn serde_round_trips_via_string() {
        let path = AbsolutePathBuf::try_from("/usr/bin/git").expect("absolute");
        let json = serde_json::to_string(&path).expect("serialize");
        assert_eq!(json, "\"/usr/bin/git\"");
        let decoded: AbsolutePathBuf = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(decoded, path);
        assert!(serde_json::from_str::<AbsolutePathBuf>("\"relative/path\"").is_err());
    }
}
