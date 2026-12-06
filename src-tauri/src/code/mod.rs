pub(crate) mod changes;
pub(crate) mod checks;
pub(crate) mod context;
pub(crate) mod execution;
pub mod file_finder;
mod directories;
pub(crate) mod files;
pub(crate) mod git;
mod journal;
pub(crate) mod local_model;
mod paths;
pub(crate) mod projects;
pub(crate) mod search;
mod state;
#[cfg(test)]
mod tests;
pub(crate) mod tools;

pub use state::CodeStore;

pub(crate) mod worktrees;
