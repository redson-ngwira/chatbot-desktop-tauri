//! System-prompt assembly from a role prompt, project instructions, and
//! extra caller instructions.

/// Base instructions included at the top of every assembled system
/// prompt. Generic coding-assistant behaviour only — it makes no claims
/// about specific tools, models, or platforms.
pub const BASE_SYSTEM_PROMPT: &str = "\
You are a coding assistant working in the user's project.

- Read the relevant code and instructions before changing anything.
- Make the smallest change that satisfies the request, following existing project conventions.
- Verify your work with the project's checks where practical, and inspect failures you introduce.
- Report accurately what you changed, what you verified, and anything you could not verify.
- Do not claim capabilities, tool results, or completed work you do not have.
- Preserve user data and unrelated local work. Ask only when a missing decision genuinely blocks the task.";

/// Assemble a system prompt from its sections, in order:
///
/// 1. [`BASE_SYSTEM_PROMPT`] under `# System`
/// 2. `role_prompt` under `# Role` (skipped when blank)
/// 3. `project_instructions` under `# Project instructions` (skipped
///    when `None` or blank)
/// 4. each entry of `user_extra` under `# Additional instructions`
///    (blank entries skipped; the section is omitted when none remain)
///
/// Sections are separated by a blank line and there is no trailing
/// newline. The caller resolves a role id to its prompt text (for
/// example via `redchats-agent-roles`) and passes the text in, keeping
/// this crate free of any role-data dependency.
pub fn assemble(
    role_prompt: &str,
    project_instructions: Option<&str>,
    user_extra: &[String],
) -> String {
    let mut sections: Vec<String> = vec![format!("# System\n{}", BASE_SYSTEM_PROMPT.trim())];

    let role_prompt = role_prompt.trim();
    if !role_prompt.is_empty() {
        sections.push(format!("# Role\n{role_prompt}"));
    }

    if let Some(project) = project_instructions
        .map(str::trim)
        .filter(|p| !p.is_empty())
    {
        sections.push(format!("# Project instructions\n{project}"));
    }

    let extras: Vec<&str> = user_extra
        .iter()
        .map(|extra| extra.trim())
        .filter(|extra| !extra.is_empty())
        .collect();
    if !extras.is_empty() {
        sections.push(format!(
            "# Additional instructions\n{}",
            extras.join("\n\n")
        ));
    }

    sections.join("\n\n")
}

/// Convenience wrapper: assemble with no project instructions.
/// Equivalent to `assemble(role_prompt, None, extra)`.
pub fn system_prompt(role_prompt: &str, extra: &[String]) -> String {
    assemble(role_prompt, None, extra)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn assembly_order_is_system_role_project_extra() {
        let out = assemble(
            "ROLE_TEXT",
            Some("PROJECT_TEXT"),
            &["EXTRA_ONE".to_owned(), "EXTRA_TWO".to_owned()],
        );
        let system = out.find(BASE_SYSTEM_PROMPT).expect("base included");
        let role = out.find("ROLE_TEXT").expect("role included");
        let project = out.find("PROJECT_TEXT").expect("project included");
        let extra = out.find("EXTRA_ONE").expect("extra included");
        assert!(system < role, "base before role");
        assert!(role < project, "role before project");
        assert!(project < extra, "project before extra");
        assert!(out.find("# System").unwrap() < role);
        assert!(out.find("# Role").unwrap() > system);
        assert!(out.find("# Project instructions").unwrap() > role);
        assert!(out.find("# Additional instructions").unwrap() > project);
        assert!(out.contains("EXTRA_TWO"));
    }

    #[test]
    fn empty_sections_are_skipped_entirely() {
        let out = assemble("  ", None, &["  ".to_owned(), String::new()]);
        assert_eq!(out, format!("# System\n{}", BASE_SYSTEM_PROMPT.trim()));
        assert!(!out.contains("# Role"));
        assert!(!out.contains("# Project instructions"));
        assert!(!out.contains("# Additional instructions"));

        let blank_project = assemble("ROLE", Some("   "), &[]);
        assert!(!blank_project.contains("# Project instructions"));
        assert!(blank_project.contains("# Role\nROLE"));
    }

    #[test]
    fn system_prompt_wrapper_has_no_project_section() {
        let out = system_prompt("ROLE_TEXT", &["EXTRA".to_owned()]);
        assert!(out.contains(BASE_SYSTEM_PROMPT.trim()));
        assert!(out.contains("# Role\nROLE_TEXT"));
        assert!(out.contains("# Additional instructions\nEXTRA"));
        assert!(!out.contains("# Project instructions"));
    }
}
