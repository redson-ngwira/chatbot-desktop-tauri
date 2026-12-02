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
    Check,
}

impl Permissions {
    pub(super) fn allows(&self, kind: ToolKind) -> bool {
        match kind {
            ToolKind::Read => true,
            ToolKind::Edit => self.stage_edits,
            ToolKind::Check => self.run_checks,
        }
    }

    pub(super) fn grant(&mut self, kind: ToolKind) {
        match kind {
            ToolKind::Edit => self.stage_edits = true,
            ToolKind::Check => self.run_checks = true,
            ToolKind::Read => {}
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
