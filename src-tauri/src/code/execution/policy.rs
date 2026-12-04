use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Permissions {
    pub stage_edits: bool,
    pub run_checks: bool,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum ToolKind {
    Read,
    Edit,
    Directory,
    Check,
}

#[derive(Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum AgentMode {
    Ask,
    Plan,
    #[default]
    Build,
}

#[cfg(test)]
#[test]
fn ask_and_plan_accept_reads_only() {
    for mode in [AgentMode::Ask, AgentMode::Plan] {
        assert!(mode.allows(ToolKind::Read));
        assert!(!mode.allows(ToolKind::Edit));
        assert!(!mode.allows(ToolKind::Check));
    }
    assert!(AgentMode::Build.allows(ToolKind::Edit));
    assert!(AgentMode::Build.allows(ToolKind::Check));
}

impl AgentMode {
    pub(super) fn allows(self, kind: ToolKind) -> bool {
        matches!(self, Self::Build) || kind == ToolKind::Read
    }
}

impl Permissions {
    pub(super) fn allows(&self, kind: ToolKind) -> bool {
        match kind {
            ToolKind::Read => true,
            ToolKind::Edit => self.stage_edits,
            ToolKind::Directory => false,
            ToolKind::Check => self.run_checks,
        }
    }

    pub(super) fn grant(&mut self, kind: ToolKind) {
        match kind {
            ToolKind::Edit => self.stage_edits = true,
            ToolKind::Check => self.run_checks = true,
            ToolKind::Read | ToolKind::Directory => {}
        }
    }
}

#[derive(Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Decision {
    Automatic,
    Once,
    Always,
    Decline,
}
