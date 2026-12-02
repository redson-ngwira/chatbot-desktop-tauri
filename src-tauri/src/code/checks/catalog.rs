use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Check {
    GoTest,
    GoBuild,
    CargoTest,
    CargoCheck,
    PythonTests,
    NodeTest,
}

impl Check {
    pub fn program(self) -> &'static str {
        match self {
            Self::GoTest | Self::GoBuild => "go",
            Self::CargoTest | Self::CargoCheck => "cargo",
            Self::PythonTests => "python3",
            Self::NodeTest => "node",
        }
    }

    pub fn args(self) -> &'static [&'static str] {
        match self {
            Self::GoTest => &["test", "./..."],
            Self::GoBuild => &["build", "-o", "/tmp/redchats-build/", "./..."],
            Self::CargoTest => &["test", "--offline", "--locked"],
            Self::CargoCheck => &["check", "--offline", "--locked"],
            Self::PythonTests => &["-m", "unittest", "discover"],
            Self::NodeTest => &["--test"],
        }
    }

    pub fn manifest(self) -> Option<&'static str> {
        match self {
            Self::GoTest | Self::GoBuild => Some("go.mod"),
            Self::CargoTest | Self::CargoCheck => Some("Cargo.toml"),
            Self::PythonTests | Self::NodeTest => None,
        }
    }
}

pub const CHECKS: [Check; 6] = [
    Check::GoTest,
    Check::GoBuild,
    Check::CargoTest,
    Check::CargoCheck,
    Check::PythonTests,
    Check::NodeTest,
];
