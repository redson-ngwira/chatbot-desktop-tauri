//! Durable parent link + reserve-before-create spawn (RP-U6/F18-T2;
//! S2-12). Split from `subagents.rs` by responsibility; every item
//! is re-exported from `execution::subagents` unchanged.

use super::super::registry::{RegistryError, RunRecord, RunRegistry};
use super::{
    CapabilityFacts, ChildDescriptor, ChildRequest, PARENT_LINK_FILE, WakeMode, child_depth_floor,
    preflight,
};
use crate::code::protocol::ParentLinkDto;
use std::io::Write;
use std::path::{Path, PathBuf};

/// Durable parent link: persisted BEFORE the child exists (accountable edge).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParentLink {
    pub parent_run_id: String,
    pub parent_task_id: Option<String>,
    pub child_run_id: String,
    pub child_task_id: Option<String>,
    pub depth_floor: u32,
    pub descriptor_version: u32,
}
/// Append one parent link durably under the caller's journal-adjacent dir.
pub fn write_parent_link(dir: &Path, link: &ParentLink) -> Result<(), String> {
    let path = dir.join(PARENT_LINK_FILE);
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("parent link open {}: {e}", path.display()))?;
    let line = serde_json::to_string(&ParentLinkDto {
        parent_run_id: link.parent_run_id.clone(),
        parent_task_id: link.parent_task_id.clone(),
        child_run_id: link.child_run_id.clone(),
        child_task_id: link.child_task_id.clone(),
        depth_floor: link.depth_floor,
        descriptor_version: link.descriptor_version,
    })
    .map_err(|e| format!("parent link encode: {e}"))?;
    writeln!(file, "{line}").map_err(|e| format!("parent link write {}: {e}", path.display()))
}

/// Read back all durable links (missing file = none yet).
pub fn read_parent_links(dir: &Path) -> Result<Vec<ParentLinkDto>, String> {
    let path = dir.join(PARENT_LINK_FILE);
    let text = match std::fs::read_to_string(&path) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(format!("parent link read {}: {e}", path.display())),
    };
    text.lines()
        .filter(|l| !l.trim().is_empty())
        .map(|l| serde_json::from_str(l).map_err(|e| format!("parent link parse {path:?}: {e}")))
        .collect()
}

/// Factory-decided worktree attachment (RP-U7); None = shared parent root.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorktreeAttachment {
    pub path: String,
    pub branch: String,
    pub base_sha: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpawnRequest {
    pub parent_run_id: String,
    pub parent_task_id: Option<String>,
    pub child_run_id: String,
    pub child_task_id: Option<String>,
    pub root: PathBuf,
    pub child: ChildRequest,
    pub resumed_depth_floor: Option<u32>,
    pub wake_mode: WakeMode,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpawnedChild {
    pub child_run_id: String,
    pub child_task_id: Option<String>,
    pub parent_link: ParentLink,
    pub descriptor: ChildDescriptor,
    pub depth_floor: u32,
    pub wake_mode: WakeMode,
    pub worktree: Option<WorktreeAttachment>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SpawnStage {
    Preflight,
    UnknownParent,
    Slot,
    Worktree,
    Link,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpawnFailure {
    pub stage: SpawnStage,
    pub reason: String,
}
impl std::fmt::Display for SpawnFailure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{self:?}")
    }
}
impl std::error::Error for SpawnFailure {}

/// RAII slot reservation: dropping uncommitted releases the slot.
pub struct SpawnReservation<'a> {
    registry: &'a mut RunRegistry,
    child_run_id: String,
    committed: bool,
}
impl<'a> SpawnReservation<'a> {
    pub fn reserve(
        registry: &'a mut RunRegistry,
        record: RunRecord,
    ) -> Result<Self, RegistryError> {
        let child_run_id = record.run_id.clone();
        registry.register(record)?;
        Ok(Self {
            registry,
            child_run_id,
            committed: false,
        })
    }
    pub fn attach_worktree(&mut self, att: &WorktreeAttachment) {
        if let Some(run) = self.registry.get_mut(&self.child_run_id) {
            run.worktree_path = Some(PathBuf::from(&att.path));
            run.branch = Some(att.branch.clone());
            run.base_sha = att.base_sha.clone();
        }
    }
    pub fn commit(mut self) {
        self.committed = true;
    }
}
impl Drop for SpawnReservation<'_> {
    fn drop(&mut self) {
        if !self.committed {
            let id = std::mem::take(&mut self.child_run_id);
            self.registry.remove_quiet(&id);
        }
    }
}

/// Spawn host half: preflight → parent check → slot reserve →
/// worktree plan (caller closure, RP-U7) → durable link → commit.
/// Every failure leg releases everything reserved so far.
pub fn spawn_child(
    reg: &mut RunRegistry,
    link_dir: &Path,
    req: &SpawnRequest,
    facts: &CapabilityFacts,
    worktree: impl FnOnce() -> Result<Option<WorktreeAttachment>, String>,
) -> Result<SpawnedChild, SpawnFailure> {
    let fail = |stage: SpawnStage, reason: String| SpawnFailure { stage, reason };
    let parent = reg.get(&req.parent_run_id).ok_or_else(|| {
        fail(
            SpawnStage::UnknownParent,
            format!("unknown parent run {:?}", req.parent_run_id),
        )
    })?;
    let parent_floor = parent.depth_floor;
    let parent_task_id = req
        .parent_task_id
        .clone()
        .or_else(|| parent.task_id.clone());
    let descriptor = preflight(&req.child, facts, parent_floor)
        .map_err(|e| fail(SpawnStage::Preflight, e.to_string()))?;
    let depth_floor = child_depth_floor(parent_floor, req.resumed_depth_floor);
    let mut record = RunRecord::new(req.child_run_id.clone(), req.root.clone());
    record.task_id = req.child_task_id.clone();
    record.parent_run_id = Some(req.parent_run_id.clone());
    record.parent_task_id = parent_task_id.clone();
    record.depth_floor = depth_floor;
    let mut reservation = SpawnReservation::reserve(reg, record)
        .map_err(|e| fail(SpawnStage::Slot, e.to_string()))?;
    let attachment = worktree().map_err(|e| fail(SpawnStage::Worktree, e))?;
    if let Some(att) = &attachment {
        reservation.attach_worktree(att);
    }
    let link = ParentLink {
        parent_run_id: req.parent_run_id.clone(),
        parent_task_id,
        child_run_id: req.child_run_id.clone(),
        child_task_id: req.child_task_id.clone(),
        depth_floor,
        descriptor_version: descriptor.version,
    };
    write_parent_link(link_dir, &link).map_err(|e| fail(SpawnStage::Link, e))?;
    reservation.commit();
    Ok(SpawnedChild {
        child_run_id: req.child_run_id.clone(),
        child_task_id: req.child_task_id.clone(),
        parent_link: link,
        descriptor,
        depth_floor,
        wake_mode: req.wake_mode,
        worktree: attachment,
    })
}
