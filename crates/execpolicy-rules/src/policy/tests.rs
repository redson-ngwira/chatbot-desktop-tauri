use super::MatchOptions;
use super::Policy;
use crate::decision::Decision;
use crate::rule::NetworkRuleProtocol;
use crate::rule::RuleMatch;

fn tokens(cmd: &[&str]) -> Vec<String> {
    cmd.iter().map(std::string::ToString::to_string).collect()
}

fn prompt_all(_: &[String]) -> Decision {
    Decision::Prompt
}

#[test]
fn allow_prefix_rule_matches() {
    let mut policy = Policy::empty();
    policy
        .add_prefix_rule(&tokens(&["git", "status"]), Decision::Allow)
        .expect("add allow rule");

    let evaluation = policy.check(&tokens(&["git", "status", "--short"]), &prompt_all);
    assert_eq!(evaluation.decision, Decision::Allow);
    assert!(evaluation.is_match());
    assert_eq!(
        evaluation.matched_rules,
        vec![RuleMatch::PrefixRuleMatch {
            matched_prefix: tokens(&["git", "status"]),
            decision: Decision::Allow,
            resolved_program: None,
            justification: None,
        }]
    );
    assert_eq!(
        policy.get_allowed_prefixes(),
        vec![tokens(&["git", "status"])]
    );
}

#[test]
fn forbidden_rule_matches_and_non_match_falls_through_to_prompt() {
    let mut policy = Policy::empty();
    policy
        .add_prefix_rule(&tokens(&["rm", "-rf"]), Decision::Forbidden)
        .expect("add forbidden rule");

    let denied = policy.check(&tokens(&["rm", "-rf", "/tmp/example"]), &prompt_all);
    assert_eq!(denied.decision, Decision::Forbidden);
    assert!(denied.is_match());

    // A command the deny rule does not match falls through to the heuristics
    // fallback, which here prompts rather than allowing.
    let other = policy.check(&tokens(&["ls", "-l"]), &prompt_all);
    assert_eq!(other.decision, Decision::Prompt);
    assert!(!other.is_match());
    assert_eq!(
        other.matched_rules,
        vec![RuleMatch::HeuristicsRuleMatch {
            command: tokens(&["ls", "-l"]),
            decision: Decision::Prompt,
        }]
    );

    // Without a fallback, matches_for_command returns no rules at all.
    assert!(
        policy
            .matches_for_command(&tokens(&["ls", "-l"]), None)
            .is_empty()
    );
    let _ = MatchOptions::default();
}

#[test]
fn strictest_decision_wins_across_matching_rules() {
    let mut policy = Policy::empty();
    policy
        .add_prefix_rule(&tokens(&["git"]), Decision::Prompt)
        .expect("add prompt rule");
    policy
        .add_prefix_rule(&tokens(&["git", "commit"]), Decision::Forbidden)
        .expect("add forbidden rule");

    let evaluation = policy.check(&tokens(&["git", "commit", "-m", "hi"]), &prompt_all);
    assert_eq!(evaluation.decision, Decision::Forbidden);
    assert_eq!(evaluation.matched_rules.len(), 2);
}

#[test]
fn network_rule_decisions_compile_into_domain_lists() {
    let mut policy = Policy::empty();
    policy
        .add_network_rule(
            "Api.GitHub.com:443",
            NetworkRuleProtocol::Https,
            Decision::Allow,
            None,
        )
        .expect("add allow network rule");
    policy
        .add_network_rule(
            "blocked.example.com",
            NetworkRuleProtocol::Https,
            Decision::Forbidden,
            None,
        )
        .expect("add deny network rule");
    policy
        .add_network_rule(
            "prompt.example.com",
            NetworkRuleProtocol::Http,
            Decision::Prompt,
            None,
        )
        .expect("add prompt network rule");

    assert_eq!(policy.network_rules().len(), 3);
    assert_eq!(
        policy.network_rules()[0].host,
        "api.github.com",
        "host is normalized: lowercased, port dropped"
    );
    let (allowed, denied) = policy.compiled_network_domains();
    assert_eq!(allowed, vec!["api.github.com".to_string()]);
    assert_eq!(denied, vec!["blocked.example.com".to_string()]);
}

#[test]
fn network_rule_rejects_wildcard_hosts() {
    let mut policy = Policy::empty();
    let err = policy
        .add_network_rule(
            "*.example.com",
            NetworkRuleProtocol::Https,
            Decision::Allow,
            None,
        )
        .expect_err("wildcard host should be rejected");
    assert!(err.to_string().contains("wildcards are not allowed"));
}

#[test]
fn decision_parse_round_trips_known_values() {
    assert_eq!(Decision::parse("allow").expect("allow"), Decision::Allow);
    assert_eq!(Decision::parse("prompt").expect("prompt"), Decision::Prompt);
    assert_eq!(
        Decision::parse("forbidden").expect("forbidden"),
        Decision::Forbidden
    );
    assert!(Decision::parse("deny").is_err());
}
