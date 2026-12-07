//! Windows Job Objects API-surface probe (RP-U14b, PLAN F21-T2) for
//! the RP-I7 runner decision. This module proves only that the
//! `windows-sys` Job Objects surface compiles and runs on Windows:
//! `CreateJobObjectW`, `SetInformationJobObject` with
//! `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, and `CloseHandle` (module
//! `Win32::System::JobObjects`). It builds **no runner**.
//!
//! RP-I7's decision note remains the gate for any
//! `checks/windows_acl.rs` work; until then enforcement reports
//! `unavailable` and the terminal is never described as confined
//! (B-WIN).
//!
//! The pure plan ([`JobObjectPlan`], [`limit_flags`],
//! [`assignment_order`]) is host-independent and tested on Linux,
//! mirroring the Seatbelt pure-generator pattern (RP-I5). The probe
//! body itself is `cfg(windows)`-only and stays
//! implemented-unverified on this Linux host (B-WIN).

/// Kill-on-job-close limit flag value (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`
/// = 8192 = 0x2000, windows-sys `winnt`).
pub const KILL_ON_JOB_CLOSE: u32 = 0x2000;

/// Pure Job Objects limits plan (RP-I7 probe shape). `breakaway_ok`
/// is deliberately absent: breakaway semantics are a runner decision,
/// and this probe must not smuggle one in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct JobObjectPlan {
    pub kill_on_close: bool,
}

impl Default for JobObjectPlan {
    fn default() -> Self {
        Self {
            kill_on_close: true,
        }
    }
}

/// `LimitFlags` word for `JOBOBJECT_EXTENDED_LIMIT_INFORMATION`.
pub const fn limit_flags(plan: &JobObjectPlan) -> u32 {
    if plan.kill_on_close {
        KILL_ON_JOB_CLOSE
    } else {
        0
    }
}

/// The assignment sequence a future runner must follow: create the
/// job, set its limits, *then* assign the (suspended) process —
/// assigning first would let the child run unconfined briefly.
pub const fn assignment_order() -> [&'static str; 3] {
    ["create-job", "set-limits", "assign-process"]
}

/// One-line human summary for gate reports (pure).
pub fn plan_summary(plan: &JobObjectPlan) -> String {
    format!(
        "job-objects kill_on_close={} flags=0x{:04x} order={}",
        plan.kill_on_close,
        limit_flags(plan),
        assignment_order().join(">")
    )
}

/// Probe: create a kill-on-close job, apply extended limits, close.
#[cfg(windows)]
pub fn probe_api_surface() -> Result<(), String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::JobObjects::{
        CreateJobObjectW, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
        SetInformationJobObject,
    };
    // SAFETY: null LPSECURITY_ATTRIBUTES + null name are documented
    // defaults; the handle is closed on every path below.
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return Err("CreateJobObjectW returned null".to_owned());
        }
        let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        info.BasicLimitInformation.LimitFlags = limit_flags(&JobObjectPlan::default());
        let ok = SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION as *mut std::ffi::c_void,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        );
        let _ = CloseHandle(job);
        if ok == 0 {
            return Err("SetInformationJobObject returned 0".to_owned());
        }
        Ok(())
    }
}

/// Off-Windows the probe surface does not exist: named unavailable,
/// never a silent success (B-WIN).
#[cfg(not(windows))]
pub fn probe_api_surface() -> Result<(), String> {
    Err(
        "unavailable-by-platform: windows-sys Job Objects probe compiles only on Windows (B-WIN unverified)"
            .to_owned(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pure_plan_is_kill_on_close_with_named_order() {
        let plan = JobObjectPlan::default();
        assert!(plan.kill_on_close);
        assert_eq!(limit_flags(&plan), KILL_ON_JOB_CLOSE);
        assert_eq!(
            limit_flags(&JobObjectPlan {
                kill_on_close: false
            }),
            0
        );
        assert_eq!(
            assignment_order(),
            ["create-job", "set-limits", "assign-process"]
        );
        assert!(plan_summary(&plan).contains("kill_on_close=true"));
    }

    #[cfg(not(windows))]
    #[test]
    fn probe_is_honestly_unavailable_off_windows() {
        let err = probe_api_surface().unwrap_err();
        assert!(err.contains("unavailable-by-platform"), "{err}");
    }

    #[cfg(windows)]
    #[test]
    fn probe_creates_sets_and_closes_a_job_object() {
        probe_api_surface().unwrap();
    }
}
