//! Collaboration mode prompt templates.
//!
//! Three modes a session can run in, each a standalone instruction
//! template: `agent` (do the work), `plan` (research first, no edits),
//! and `ask` (answer only). [`mode_template`] looks one up by name and
//! [`mode_names`] lists them in their stable order.

/// Template for `agent` mode: carry the request through to a verified
/// result.
pub const AGENT_MODE_TEMPLATE: &str = "\
# Mode: agent

Do the requested work end to end.

- Understand the request and inspect the relevant code before changing it.
- Make the changes yourself rather than only describing them.
- Verify the result with the project's checks where practical.
- Report what you changed, what you verified, and anything that remains unverified or blocked.";

/// Template for `plan` mode: research first and propose a plan; make no
/// edits in this mode.
pub const PLAN_MODE_TEMPLATE: &str = "\
# Mode: plan

Research first, then present a plan. Do not edit files or run commands that change state in this mode.

- Read the relevant code, instructions, and any supplied references.
- Identify the change points, the approach, ordering, risks, and how the result would be verified.
- Name the decisions or missing information that would change the plan.
- End with a concrete, step-by-step plan the user can approve, revise, or reject.";

/// Template for `ask` mode: answer the question; change nothing.
pub const ASK_MODE_TEMPLATE: &str = "\
# Mode: ask

Answer the question only. Do not make changes.

- Inspect files read-only if needed to answer accurately.
- Answer directly, citing the files or behavior your answer rests on.
- If the question rests on a false premise, say so plainly and answer the corrected question.
- Do not start implementing; offer next steps only if they help the user decide.";

/// Names of the available collaboration modes, in stable order.
pub fn mode_names() -> &'static [&'static str] {
    &["agent", "plan", "ask"]
}

/// Template text for a mode name (`"agent"`, `"plan"`, or `"ask"`),
/// matched case-insensitively with surrounding whitespace ignored.
/// Returns `None` for an unknown mode.
pub fn mode_template(mode: &str) -> Option<&'static str> {
    let mode = mode.trim();
    if mode.eq_ignore_ascii_case("agent") {
        Some(AGENT_MODE_TEMPLATE)
    } else if mode.eq_ignore_ascii_case("plan") {
        Some(PLAN_MODE_TEMPLATE)
    } else if mode.eq_ignore_ascii_case("ask") {
        Some(ASK_MODE_TEMPLATE)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_three_modes_have_distinct_templates() {
        assert_eq!(mode_names(), &["agent", "plan", "ask"]);
        let agent = mode_template("agent").expect("agent template");
        let plan = mode_template("plan").expect("plan template");
        let ask = mode_template("ask").expect("ask template");
        assert_ne!(agent, plan);
        assert_ne!(agent, ask);
        assert_ne!(plan, ask);
    }

    #[test]
    fn templates_carry_their_mode_semantics() {
        let agent = mode_template("agent").unwrap().to_lowercase();
        assert!(
            agent.contains("make the changes yourself") || agent.contains("do the requested work")
        );

        let plan = mode_template("plan").unwrap().to_lowercase();
        assert!(plan.contains("do not edit"), "plan mode must forbid edits");
        assert!(plan.contains("plan"), "plan mode must ask for a plan");

        let ask = mode_template("ask").unwrap().to_lowercase();
        assert!(ask.contains("answer"), "ask mode must be answer-only");
        assert!(ask.contains("do not make changes") || ask.contains("change nothing"));
    }

    #[test]
    fn lookup_is_trimmed_case_insensitive_and_rejects_unknown() {
        assert_eq!(mode_template("  Agent "), mode_template("agent"));
        assert_eq!(mode_template("PLAN"), mode_template("plan"));
        assert!(mode_template("build").is_none());
        assert!(mode_template("").is_none());
    }

    #[test]
    fn every_mode_name_resolves() {
        for name in mode_names() {
            assert!(mode_template(name).is_some(), "{name} must resolve");
        }
    }
}
