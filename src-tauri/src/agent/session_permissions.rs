use std::collections::HashSet;

#[derive(Default, Clone)]
pub(crate) struct SessionPermissions {
    pub(crate) commands: HashSet<String>,
    pub(crate) run_in_sandbox: bool,
}
