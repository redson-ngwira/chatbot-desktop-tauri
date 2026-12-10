//! `cfg(windows)` Job Object runner behind [`super::run_windows`].
//!
//! Execution model (fail-closed at every step):
//! 1. Create a job, set extended limits (`KILL_ON_JOB_CLOSE`
//!    always; `BREAKAWAY_OK` only when the plan allows it;
//!    aggregate job-memory cap from `max_memory_bytes`;
//!    active-process cap from `effective_active_process_limit`).
//! 2. `CreateProcessW` the quoted command line `CREATE_SUSPENDED`
//!    with stdio redirected to temp files (stdin from `NUL`).
//! 3. `AssignProcessToJobObject` *before* resuming — if assignment
//!    fails the suspended child is terminated, never resumed
//!    unconfined.
//! 4. `ResumeThread`, wait, read outputs, close the job last
//!    (kill-on-close then reaps any grandchildren).
//!
//! Everything is `unsafe` Win32 FFI; each block carries its safety
//! argument. Handles are RAII-guarded so early returns cannot leak
//! a job (which would also leak its kill-on-close duty).

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

use windows_sys::Win32::Foundation::{
    CloseHandle, GetLastError, GENERIC_READ, GENERIC_WRITE, HANDLE, INVALID_HANDLE_VALUE,
};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, FILE_SHARE_READ, FILE_SHARE_WRITE,
};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOB_OBJECT_LIMIT_BREAKAWAY_OK, JOB_OBJECT_LIMIT_JOB_MEMORY,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
};
use windows_sys::Win32::System::Threading::{
    CreateProcessW, GetExitCodeProcess, ResumeThread, TerminateProcess, WaitForSingleObject,
    CREATE_SUSPENDED, PROCESS_INFORMATION, STARTF_USESTDHANDLES, STARTUPINFOW,
};
use crate::runner::{WindowsPlan, effective_active_process_limit, quote_command_line};
use crate::service::{WinError, WinOutput};

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// RAII wrapper closing a Win32 handle exactly once.
struct OwnedHandle(HANDLE);

impl OwnedHandle {
    fn close(&mut self) {
        if !self.0.is_null() {
            // SAFETY: handle came from a successful creation call and
            // is nulled out here so it can never double-close.
            unsafe {
                CloseHandle(self.0);
            }
            self.0 = std::ptr::null_mut();
        }
    }
}

impl Drop for OwnedHandle {
    fn drop(&mut self) {
        self.close();
    }
}

fn run_failed(step: &str) -> WinError {
    // SAFETY: GetLastError is a thread-local read of the last Win32
    // failure, valid immediately after the failing call.
    let gle = unsafe { GetLastError() };
    WinError::RunFailed {
        detail: format!("{step} failed (GetLastError {gle})"),
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn wide_path(p: &std::path::Path) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    p.as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

fn inheritable_sa() -> windows_sys::Win32::Security::SECURITY_ATTRIBUTES {
    // Child std handles must be inheritable or the spawn silently
    // loses stdout/stderr (found via the Wine-run tests).
    windows_sys::Win32::Security::SECURITY_ATTRIBUTES {
        nLength: std::mem::size_of::<windows_sys::Win32::Security::SECURITY_ATTRIBUTES>()
            as u32,
        lpSecurityDescriptor: std::ptr::null_mut(),
        bInheritHandle: 1,
    }
}

fn create_temp_file(path: &std::path::Path, access: u32) -> Result<OwnedHandle, WinError> {
    let w = wide_path(path);
    let sa = inheritable_sa();
    // SAFETY: w is NUL-terminated and outlives the call; sa is a
    // valid stack struct for the call duration.
    let handle = unsafe {
        CreateFileW(
            w.as_ptr(),
            access,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            &sa,
            CREATE_ALWAYS,
            FILE_ATTRIBUTE_NORMAL,
            std::ptr::null_mut(),
        )
    };
    if handle == INVALID_HANDLE_VALUE || handle.is_null() {
        return Err(run_failed("CreateFileW (temp capture)"));
    }
    Ok(OwnedHandle(handle))
}

fn create_job(plan: &WindowsPlan) -> Result<OwnedHandle, WinError> {
    // SAFETY: null attrs/name are valid per CreateJobObjectW docs.
    let job_raw = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
    if job_raw.is_null() {
        return Err(run_failed("CreateJobObjectW"));
    }
    let job = OwnedHandle(job_raw);
    let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { std::mem::zeroed() };
    let mut flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if plan.limits.breakaway_ok {
        flags |= JOB_OBJECT_LIMIT_BREAKAWAY_OK;
    }
    if plan.limits.max_memory_bytes > 0 {
        flags |= JOB_OBJECT_LIMIT_JOB_MEMORY;
        info.JobMemoryLimit =
            usize::try_from(plan.limits.max_memory_bytes).unwrap_or(usize::MAX);
    }
    info.BasicLimitInformation.LimitFlags = flags;
    info.BasicLimitInformation.ActiveProcessLimit = effective_active_process_limit(&plan.limits);
    // SAFETY: info is fully initialized for the fields we set (rest
    // zeroed); size matches the struct; class is the extended-limits
    // class documented for this struct.
    let ok = unsafe {
        SetInformationJobObject(
            job.0,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const std::ffi::c_void,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        )
    };
    if ok == 0 {
        return Err(run_failed("SetInformationJobObject"));
    }
    Ok(job)
}

fn temp_capture_paths() -> (PathBuf, PathBuf) {
    let n = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir();
    let pid = std::process::id();
    (
        dir.join(format!("redchats-winsbx-{pid}-{n}-stdout.tmp")),
        dir.join(format!("redchats-winsbx-{pid}-{n}-stderr.tmp")),
    )
}

fn remove_temps(paths: &[&std::path::Path]) {
    for p in paths {
        let _ = std::fs::remove_file(p);
    }
}

/// Spawn `plan` suspended with stdio redirected to the capture
/// handles. Caller owns assignment/resume and handle closing.
fn spawn_suspended(
    plan: &WindowsPlan,
    stdin: HANDLE,
    stdout: HANDLE,
    stderr: HANDLE,
) -> Result<PROCESS_INFORMATION, WinError> {
    let mut startup: STARTUPINFOW = unsafe { std::mem::zeroed() };
    startup.cb = std::mem::size_of::<STARTUPINFOW>() as u32;
    startup.dwFlags = STARTF_USESTDHANDLES;
    startup.hStdInput = stdin;
    startup.hStdOutput = stdout;
    startup.hStdError = stderr;
    let mut cmdline: Vec<u16> = quote_command_line(&plan.command)
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    let cwd_wide: Vec<u16> = plan.cwd.as_ref().map_or_else(Vec::new, |p| wide_path(p));
    let mut pi: PROCESS_INFORMATION = unsafe { std::mem::zeroed() };
    // SAFETY: cmdline/cwd buffers outlive the call; startup handles
    // are inheritable via bInheritHandles=TRUE; pi is caller-owned
    // zeroed storage CreateProcessW fills on success.
    let ok = unsafe {
        CreateProcessW(
            std::ptr::null(),
            cmdline.as_mut_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            1, // bInheritHandles
            CREATE_SUSPENDED,
            std::ptr::null(),
            if cwd_wide.is_empty() {
                std::ptr::null()
            } else {
                cwd_wide.as_ptr()
            },
            &startup,
            &mut pi,
        )
    };
    if ok == 0 {
        return Err(run_failed("CreateProcessW"));
    }
    Ok(pi)
}

pub(super) fn run(plan: &WindowsPlan) -> Result<WinOutput, WinError> {
    let job = create_job(plan)?;
    let (out_path, err_path) = temp_capture_paths();
    let temps: [&std::path::Path; 2] = [&out_path, &err_path];
    let mut stdout_h = create_temp_file(&out_path, GENERIC_WRITE)?;
    let mut stderr_h = create_temp_file(&err_path, GENERIC_WRITE)?;
    let nul_w = wide("NUL");
    let stdin_sa = inheritable_sa();
    // SAFETY: nul_w is NUL-terminated and outlives the call.
    let stdin_raw = unsafe {
        CreateFileW(
            nul_w.as_ptr(),
            GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            &stdin_sa,
            3, // OPEN_EXISTING
            FILE_ATTRIBUTE_NORMAL,
            std::ptr::null_mut(),
        )
    };
    if stdin_raw == INVALID_HANDLE_VALUE || stdin_raw.is_null() {
        remove_temps(&temps);
        return Err(run_failed("CreateFileW (NUL stdin)"));
    }
    let mut stdin_h = OwnedHandle(stdin_raw);
    let pi = spawn_suspended(plan, stdin_h.0, stdout_h.0, stderr_h.0);
    // Parent copies are no longer needed either way (the child has
    // duplicates on success; on failure nothing was spawned).
    stdin_h.close();
    stdout_h.close();
    stderr_h.close();
    let pi = match pi {
        Ok(pi) => pi,
        Err(e) => {
            remove_temps(&temps);
            return Err(e);
        }
    };
    let process = OwnedHandle(pi.hProcess);
    let thread = OwnedHandle(pi.hThread);
    // Assign BEFORE resume: any failure terminates the suspended
    // child — it is never resumed unconfined.
    // SAFETY: both handles are live and owned by the guards above.
    let assigned = unsafe { AssignProcessToJobObject(job.0, process.0) };
    if assigned == 0 {
        // SAFETY: process handle is live (child still suspended).
        unsafe {
            TerminateProcess(process.0, 1);
            WaitForSingleObject(process.0, 0xFFFF_FFFF);
        }
        remove_temps(&temps);
        return Err(run_failed("AssignProcessToJobObject"));
    }
    // SAFETY: thread handle is the suspended main thread.
    unsafe {
        ResumeThread(thread.0);
        WaitForSingleObject(process.0, 0xFFFF_FFFF);
    }
    let mut code_u32: u32 = 0;
    // SAFETY: code_u32 outlives the call; handle is live.
    let got_code = unsafe { GetExitCodeProcess(process.0, &mut code_u32) };
    let code = if got_code != 0 && code_u32 != 259 {
        Some(code_u32 as i32)
    } else {
        None
    };
    // Handles dropped here (process/thread), job guard closes last
    // at scope exit after outputs are read (kill-on-close reaps any
    // grandchildren that outlived the main process).
    drop(thread);
    drop(process);
    let stdout = std::fs::read(&out_path).unwrap_or_default();
    let stderr = std::fs::read(&err_path).unwrap_or_default();
    remove_temps(&temps);
    Ok(WinOutput {
        stdout,
        stderr,
        code,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runner::build_plan;
    use std::path::Path;

    #[test]
    fn echo_runs_confined_and_captures_output() {
        let plan = build_plan(
            &["cmd".to_owned(), "/c".to_owned(), "echo hello-sandbox".to_owned()],
            None,
            &crate::runner::JobLimits::default(),
        )
        .unwrap();
        let out = run(&plan).expect("echo must run confined");
        assert_eq!(out.code, Some(0));
        assert!(
            String::from_utf8_lossy(&out.stdout).contains("hello-sandbox"),
            "stdout: {:?}",
            String::from_utf8_lossy(&out.stdout)
        );
    }

    #[test]
    fn missing_program_is_run_failed() {
        let plan = build_plan(
            &["redchats-no-such-program-xyz".to_owned()],
            Some(Path::new(".")),
            &crate::runner::JobLimits::default(),
        )
        .unwrap();
        match run(&plan) {
            Err(WinError::RunFailed { .. }) => {}
            other => panic!("expected RunFailed, got {other:?}"),
        }
    }
}
