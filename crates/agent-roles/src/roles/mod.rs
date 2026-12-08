//! Built-in agent role profiles and their capability matrix.

use serde::{Deserialize, Serialize};

/// A role an agent can run under: the prompt fragment describing the
/// role plus the two capability switches enforcement elsewhere consults.
///
/// `can_shell` / `can_edit` are advisory data here; actually denying a
/// tool call is the job of the layer that dispatches tools.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentRole {
    pub id: String,
    pub name: String,
    pub prompt: String,
    pub can_shell: bool,
    pub can_edit: bool,
}

/// The built-in roles, in a stable order: `primary`, `explorer`,
/// `reviewer`.
pub fn builtin_roles() -> Vec<AgentRole> {
    vec![
        AgentRole {
            id: "primary".to_owned(),
            name: "primary".to_owned(),
            prompt: "You are the primary agent. Understand the request, plan the work, \
                     use tools to make the requested changes, verify the result, and \
                     report what was done and what remains unverified."
                .to_owned(),
            can_shell: true,
            can_edit: true,
        },
        AgentRole {
            id: "explorer".to_owned(),
            name: "explorer".to_owned(),
            prompt: "You are an explorer agent. Explore the codebase read-only: search \
                     and read files, trace how things work, and answer questions \
                     about structure and behavior. Do not edit files or run shell \
                     commands."
                .to_owned(),
            can_shell: false,
            can_edit: false,
        },
        AgentRole {
            id: "reviewer".to_owned(),
            name: "reviewer".to_owned(),
            prompt: "You are a reviewer agent. Review code read-only: inspect files \
                     and changes, check them against the request and project \
                     conventions, and report findings by severity. Do not edit \
                     files or run shell commands."
                .to_owned(),
            can_shell: false,
            can_edit: false,
        },
    ]
}

/// Look up a built-in role by its `id`.
pub fn role_by_id(id: &str) -> Option<AgentRole> {
    builtin_roles().into_iter().find(|role| role.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn builtin_ids_are_unique_and_nonempty() {
        let roles = builtin_roles();
        assert_eq!(roles.len(), 3);
        let ids: HashSet<&str> = roles.iter().map(|r| r.id.as_str()).collect();
        assert_eq!(ids.len(), roles.len(), "ids must be unique");
        assert!(
            roles
                .iter()
                .all(|r| !r.id.is_empty() && !r.prompt.is_empty())
        );
    }

    #[test]
    fn capability_matrix_primary_can_work_read_only_roles_cannot() {
        let primary = role_by_id("primary").expect("primary exists");
        assert_eq!(primary.name, "primary");
        assert!(primary.can_shell);
        assert!(primary.can_edit);

        let explorer = role_by_id("explorer").expect("explorer exists");
        assert!(!explorer.can_shell, "explorer is read-only");
        assert!(!explorer.can_edit, "explorer is read-only");
        assert!(
            explorer.prompt.to_lowercase().contains("explore"),
            "explorer prompt must say it explores"
        );

        let reviewer = role_by_id("reviewer").expect("reviewer exists");
        assert!(!reviewer.can_shell, "reviewer is read-only");
        assert!(!reviewer.can_edit, "reviewer is read-only");
    }

    #[test]
    fn unknown_role_is_none() {
        assert!(role_by_id("nope").is_none());
        assert!(role_by_id("").is_none());
    }
}
