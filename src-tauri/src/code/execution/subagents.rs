//! Subagent spawn/result host half (RP-U6/F18-T2; S2-12).

use super::super::protocol::ChildDescriptorDto;

pub const DESCRIPTOR_VERSION: u32 = 1;
pub const DIAGNOSTIC_CAP_BYTES: usize = 4096;
pub const DIAGNOSTIC_TRUNCATION_MARKER: &str = "[diagnostic truncated]";
pub const PARENT_LINK_FILE: &str = "delegation-links.jsonl";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CapabilitySupport {
    Supported,
    Unsupported,
    Unknown,
}

/// Preflight facts; `tools` from the RP-I1 payload (caller-filled).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CapabilityFacts {
    pub tools: Vec<String>,
    pub model: CapabilitySupport,
    pub effort: CapabilitySupport,
    pub persona: CapabilitySupport,
    pub tool_filter: CapabilitySupport,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ChildRequest {
    pub provider: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
    pub persona: Option<String>,
    pub tool_filter: Option<Vec<String>>,
    pub tools: Vec<String>,
    pub max_depth: u32,
}

/// Versioned composition snapshot for cold resume — never whole options.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ChildDescriptor {
    pub version: u32,
    pub provider: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
    pub persona: Option<String>,
    pub tool_filter: Option<Vec<String>>,
}
impl ChildDescriptor {
    pub fn to_dto(&self) -> ChildDescriptorDto {
        ChildDescriptorDto {
            version: self.version,
            provider: self.provider.clone(),
            model: self.model.clone(),
            effort: self.effort.clone(),
            persona: self.persona.clone(),
            tool_filter: self.tool_filter.clone(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PreflightRefusal {
    DepthExceeded { child_depth: u32, max_depth: u32 },
    UnknownTool(String),
    UnknownCapability(&'static str),
    UnsupportedCapability(&'static str),
}
impl std::fmt::Display for PreflightRefusal {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{self:?}")
    }
}
impl std::error::Error for PreflightRefusal {}

fn require_supported(s: CapabilitySupport, field: &'static str) -> Result<(), PreflightRefusal> {
    match s {
        CapabilitySupport::Supported => Ok(()),
        CapabilitySupport::Unsupported => Err(PreflightRefusal::UnsupportedCapability(field)),
        CapabilitySupport::Unknown => Err(PreflightRefusal::UnknownCapability(field)),
    }
}

/// Child inherits parent floor + 1, raised (never lowered) by a resumed floor.
pub fn child_depth_floor(parent_floor: u32, resumed_floor: Option<u32>) -> u32 {
    resumed_floor
        .unwrap_or(0)
        .max(parent_floor.saturating_add(1))
}

/// Preflight at child begin (pattern 1): depth + every requested
/// capability checked BEFORE any slot/worktree/session exists.
pub fn preflight(
    req: &ChildRequest,
    facts: &CapabilityFacts,
    parent_floor: u32,
) -> Result<ChildDescriptor, PreflightRefusal> {
    let child_depth = parent_floor.saturating_add(1);
    if child_depth > req.max_depth {
        return Err(PreflightRefusal::DepthExceeded {
            child_depth,
            max_depth: req.max_depth,
        });
    }
    for tool in req.tools.iter().chain(req.tool_filter.iter().flatten()) {
        if !facts.tools.iter().any(|known| known == tool) {
            return Err(PreflightRefusal::UnknownTool(tool.clone()));
        }
    }
    if req.model.is_some() {
        require_supported(facts.model, "model")?;
    }
    if req.effort.is_some() {
        require_supported(facts.effort, "effort")?;
    }
    if req.persona.is_some() {
        require_supported(facts.persona, "persona")?;
    }
    if req.tool_filter.is_some() {
        require_supported(facts.tool_filter, "toolFilter")?;
    }
    Ok(ChildDescriptor {
        version: DESCRIPTOR_VERSION,
        provider: req.provider.clone(),
        model: req.model.clone(),
        effort: req.effort.clone(),
        persona: req.persona.clone(),
        tool_filter: req.tool_filter.clone(),
    })
}

mod result;

pub use result::{StopReason, SubagentResult, WakeMode, WakePlan, collect_result, plan_wake};
mod spawn;

pub use spawn::{
    ParentLink, SpawnFailure, SpawnRequest, SpawnReservation, SpawnStage, SpawnedChild,
    WorktreeAttachment, read_parent_links, spawn_child, write_parent_link,
};
#[cfg(test)]
mod tests;
